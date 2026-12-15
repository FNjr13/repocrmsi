import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'

const AVANZADOS = ['VISITA', 'NEGOCIACION', 'GANADO']

function origenDe(l: { source: string; utmMedium: string | null; utmCampaign: string | null }) {
  if (l.utmMedium === 'click_to_whatsapp') return l.utmCampaign ? `Anuncio ${l.utmCampaign}` : 'Anuncio (sin id)'
  return l.source
}

function mediana(xs: number[]) {
  if (!xs.length) return null
  const o = [...xs].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

// Efectividad de la pauta (qué origen trae leads calificados) y seguimiento de cada asesor, por proyecto.
export async function GET(req: NextRequest) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const projectId = req.nextUrl.searchParams.get('projectId')
  const dias = Math.min(365, Math.max(1, Number(req.nextUrl.searchParams.get('dias')) || 30))
  if (!projectId) return NextResponse.json({ error: 'Falta el proyecto' }, { status: 400 })
  const desde = new Date(Date.now() - dias * 24 * 3600 * 1000)

  const leads = await prisma.lead.findMany({
    where: { projectId, createdAt: { gte: desde } },
    select: {
      id: true, source: true, utmMedium: true, utmCampaign: true, stage: true, agentId: true,
      agent: { select: { name: true } },
      agentConversation: { select: { temperature: true, score: true, status: true } },
      whatsappMessages: { select: { direction: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
      agentSuggestions: { where: { status: 'PENDIENTE' }, select: { createdAt: true } },
    },
  })

  // Pauta: por origen
  const porOrigen = new Map<string, { origen: string; leads: number; caliente: number; tibio: number; frio: number; basura: number; sinCalificar: number; puntajes: number[]; avanzaron: number }>()
  for (const l of leads) {
    const k = origenDe(l)
    const o = porOrigen.get(k) ?? { origen: k, leads: 0, caliente: 0, tibio: 0, frio: 0, basura: 0, sinCalificar: 0, puntajes: [], avanzaron: 0 }
    o.leads++
    const t = l.agentConversation?.temperature
    if (t === 'caliente' || t === 'tibio' || t === 'frio' || t === 'basura') o[t]++
    else o.sinCalificar++
    if (l.agentConversation?.score != null) o.puntajes.push(l.agentConversation.score)
    if (AVANZADOS.includes(l.stage)) o.avanzaron++
    porOrigen.set(k, o)
  }

  // Seguimiento: por asesor
  const ahora = Date.now()
  const porAsesor = new Map<string, { asesor: string; leads: number; respondidos: number; minutos: number[]; sinRespuesta24h: number; borradoresPendientes: number; calientes: number; avanzaron: number }>()
  for (const l of leads) {
    const k = l.agent?.name ?? 'Asistente (sin asesora aún)'
    const a = porAsesor.get(k) ?? { asesor: k, leads: 0, respondidos: 0, minutos: [], sinRespuesta24h: 0, borradoresPendientes: 0, calientes: 0, avanzaron: 0 }
    a.leads++
    const primeraEntrada = l.whatsappMessages.find(m => m.direction === 'INBOUND')
    const primeraSalida = primeraEntrada && l.whatsappMessages.find(m => m.direction === 'OUTBOUND' && m.createdAt >= primeraEntrada.createdAt)
    if (primeraSalida && primeraEntrada) {
      a.respondidos++
      a.minutos.push((primeraSalida.createdAt.getTime() - primeraEntrada.createdAt.getTime()) / 60000)
    } else if (primeraEntrada && ahora - primeraEntrada.createdAt.getTime() > 24 * 3600 * 1000) {
      a.sinRespuesta24h++
    }
    a.borradoresPendientes += l.agentSuggestions.length
    if (l.agentConversation?.temperature === 'caliente') a.calientes++
    if (AVANZADOS.includes(l.stage)) a.avanzaron++
    porAsesor.set(k, a)
  }

  return NextResponse.json({
    dias,
    totalLeads: leads.length,
    pauta: [...porOrigen.values()]
      .map(({ puntajes, ...o }) => ({ ...o, puntajePromedio: puntajes.length ? Math.round(puntajes.reduce((x, y) => x + y, 0) / puntajes.length) : null }))
      .sort((a, b) => b.leads - a.leads),
    asesores: [...porAsesor.values()]
      .map(({ minutos, ...a }) => { const m = mediana(minutos); return { ...a, minutosPrimeraRespuesta: m == null ? null : Math.round(m) } })
      .sort((a, b) => b.leads - a.leads),
  })
}
