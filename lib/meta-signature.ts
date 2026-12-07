import { createHmac, timingSafeEqual } from 'node:crypto'

// Meta firma cada webhook con el "App Secret" de la app (cabecera X-Hub-Signature-256).
// Sin esta verificación cualquiera podría enviar leads o mensajes falsos a las rutas públicas.
// META_APP_SECRET admite varios secretos separados por coma (por ejemplo, si WhatsApp y
// Lead Ads usan apps de Meta distintas).

function secretos(): string[] {
  return (process.env.META_APP_SECRET || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
}

export type ResultadoFirma = { ok: true } | { ok: false; motivo: string }

export function verificarFirmaMeta(rawBody: string, cabecera: string | null): ResultadoFirma {
  const lista = secretos()
  if (lista.length === 0) {
    // En desarrollo se permite probar sin secreto; en producción nunca.
    if (process.env.NODE_ENV !== 'production') return { ok: true }
    return { ok: false, motivo: 'META_APP_SECRET no está configurado' }
  }
  if (!cabecera?.startsWith('sha256=')) return { ok: false, motivo: 'Falta la firma X-Hub-Signature-256' }

  const recibida = Buffer.from(cabecera.slice('sha256='.length), 'hex')
  for (const secreto of lista) {
    const esperada = createHmac('sha256', secreto).update(rawBody, 'utf8').digest()
    if (recibida.length === esperada.length && timingSafeEqual(recibida, esperada)) return { ok: true }
  }
  return { ok: false, motivo: 'Firma inválida' }
}

// Token de verificación del webhook (paso de suscripción en Meta). Solo desde variables de
// entorno: el repositorio no debe contener valores por defecto que cualquiera pueda leer.
export function tokenVerificacionValido(token: string | null, ...variables: string[]): boolean {
  if (!token) return false
  const validos = variables.map(v => process.env[v]?.trim()).filter((v): v is string => !!v)
  return validos.includes(token)
}
