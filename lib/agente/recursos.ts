// Recursos que el asistente puede enviar por WhatsApp: archivos (brochure en PDF, planos),
// la ubicación del proyecto y enlaces (tour, video). El equipo los carga; el asistente solo
// elige cuál mandar y cuándo, y nunca envía nada fuera de esta lista.
import { enviarWhatsApp } from '@/lib/whatsapp'

export type TipoRecurso = 'archivo' | 'ubicacion' | 'enlace'

export interface Recurso {
  id: string
  tipo: TipoRecurso
  nombre: string
  /** Cuándo conviene enviarlo; el asistente lo lee para decidir. */
  cuando: string
  /** Enlace público (https) al archivo, al mapa o a la página, o un archivo guardado en Plataforma (/material/…). */
  url: string
  /** Solo ubicación: si se cargan, se envía el pin de WhatsApp además del enlace. */
  latitud: number | null
  longitud: number | null
  direccion: string | null
}

export class ErrorRecursos extends Error {}

const TIPOS: TipoRecurso[] = ['archivo', 'ubicacion', 'enlace']

/** Archivos guardados dentro de Plataforma, en public/material: se publican con la app. */
const PROPIO = /^\/material\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/

function urlPublica(v: unknown, nombre: string) {
  const s = String(v ?? '').trim()
  if (s.startsWith('/')) {
    if (!PROPIO.test(s) || s.includes('..')) throw new ErrorRecursos(`«${nombre}»: los archivos propios van en /material/… (por ejemplo /material/brochure.pdf).`)
    return s
  }
  let u: URL
  try { u = new URL(s) } catch { throw new ErrorRecursos(`«${nombre}» necesita un enlace completo (https://…).`) }
  if (u.protocol !== 'https:') throw new ErrorRecursos(`El enlace de «${nombre}» debe empezar con https:// para que WhatsApp lo pueda abrir.`)
  return u.toString()
}

function coord(v: unknown, max: number, nombre: string) {
  if (v === '' || v == null) return null
  const n = Number(v)
  if (!Number.isFinite(n) || Math.abs(n) > max) throw new ErrorRecursos(`Coordenada no válida en «${nombre}».`)
  return n
}

/** Valida lo que el equipo carga en el panel. */
export function validarRecursos(v: unknown): Recurso[] {
  if (v == null) return []
  if (!Array.isArray(v)) throw new ErrorRecursos('Los recursos deben ser una lista.')
  const ids = new Set<string>()
  return v.slice(0, 30).map((raw, i) => {
    const r = (raw ?? {}) as Record<string, unknown>
    const nombre = String(r.nombre ?? '').trim().slice(0, 80)
    if (!nombre) throw new ErrorRecursos(`El recurso ${i + 1} necesita un nombre.`)
    const tipo = String(r.tipo) as TipoRecurso
    if (!TIPOS.includes(tipo)) throw new ErrorRecursos(`Tipo no válido en «${nombre}».`)
    let id = String(r.id || nombre).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || `recurso-${i + 1}`
    while (ids.has(id)) id = `${id}-${i + 1}`
    ids.add(id)
    const latitud = tipo === 'ubicacion' ? coord(r.latitud, 90, nombre) : null
    const longitud = tipo === 'ubicacion' ? coord(r.longitud, 180, nombre) : null
    if ((latitud == null) !== (longitud == null)) throw new ErrorRecursos(`«${nombre}»: carga latitud y longitud juntas, o ninguna.`)
    return {
      id, tipo, nombre,
      cuando: String(r.cuando ?? '').trim().slice(0, 300),
      url: urlPublica(r.url, nombre),
      latitud, longitud,
      direccion: tipo === 'ubicacion' ? (String(r.direccion ?? '').trim().slice(0, 200) || null) : null,
    }
  })
}

/** Lee los recursos guardados sin romper si hay algo viejo o mal cargado. */
export function leerRecursos(v: unknown): Recurso[] {
  try { return validarRecursos(v) } catch { return [] }
}

/** Dirección pública de la app, para armar el enlace completo de un archivo propio. */
function baseApp() {
  const v = process.env.APP_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
  return v.startsWith('https://') ? v.replace(/\/+$/, '') : null
}

/** Enlace completo que recibe WhatsApp. Un archivo propio sin dirección pública no se puede enviar. */
export function enlaceCompleto(url: string) {
  if (!url.startsWith('/')) return url
  const base = baseApp()
  if (!base) throw new Error('Falta la dirección pública de la app (APP_URL) para enviar archivos guardados en Plataforma.')
  return base + url
}

function nombreArchivo(r: Recurso, url: string) {
  const ultimo = decodeURIComponent(new URL(url).pathname.split('/').pop() || '')
  return /\.[a-z0-9]{2,5}$/i.test(ultimo) ? ultimo : `${r.nombre}.pdf`
}

/** Envía un recurso por WhatsApp. Devuelve el estado del último mensaje. */
export async function enviarRecurso(r: Recurso, opts: { leadId: string; sessionAgentId?: string | null; phoneNumberId?: string | null; automatico?: boolean }) {
  const base = { leadId: opts.leadId, author: 'AGENTE' as const, sessionAgentId: opts.sessionAgentId, phoneNumberId: opts.phoneNumberId, automatico: opts.automatico }
  const url = enlaceCompleto(r.url)
  if (r.tipo === 'archivo') {
    return enviarWhatsApp({ ...base, type: 'document', message: `📎 ${r.nombre}`, media: { type: 'document', link: url, filename: nombreArchivo(r, url), caption: r.nombre } })
  }
  if (r.tipo === 'ubicacion' && r.latitud != null && r.longitud != null) {
    const pin = await enviarWhatsApp({ ...base, type: 'location', message: `📍 ${r.nombre}${r.direccion ? ` — ${r.direccion}` : ''}`, media: { type: 'location', latitude: r.latitud, longitude: r.longitud, name: r.nombre, address: r.direccion ?? undefined } })
    if (pin.status === 'FAILED') return pin
  }
  const icono = r.tipo === 'ubicacion' ? '📍' : '🔗'
  return enviarWhatsApp({ ...base, message: `${icono} ${r.nombre}\n${url}` })
}
