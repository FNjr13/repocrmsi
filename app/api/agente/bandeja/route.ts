import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'

// Bandeja del asistente: a quién atiende, a quién pasó y a quién apartó.
export async function GET(req: NextRequest) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const projectId = req.nextUrl.searchParams.get('projectId')
  if (!projectId) return NextResponse.json({ error: 'Falta el proyecto' }, { status: 400 })
  const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000)

  const conversaciones = await prisma.agentConversation.findMany({
    where: { projectId, OR: [{ status: { in: ['ACTIVA', 'SEGUIMIENTO'] } }, { updatedAt: { gte: desde } }] },
    orderBy: { updatedAt: 'desc' },
    take: 300,
    select: {
      leadId: true, status: true, automatic: true, autoReplies: true, temperature: true, score: true, summary: true,
      closedAt: true, closedBy: true, closedReason: true, updatedAt: true,
      lead: {
        select: {
          firstName: true, lastName: true, phone: true, agent: { select: { name: true } },
          whatsappMessages: { orderBy: { createdAt: 'desc' }, take: 1, select: { content: true, direction: true, createdAt: true } },
          agentSuggestions: { where: { status: 'PENDIENTE' }, select: { id: true } },
        },
      },
    },
  })

  const fila = (c: (typeof conversaciones)[number]) => ({
    leadId: c.leadId,
    nombre: `${c.lead.firstName} ${c.lead.lastName}`.trim(),
    telefono: c.lead.phone,
    asesora: c.lead.agent?.name ?? null,
    estado: c.status,
    automatico: c.automatic,
    respuestas: c.autoReplies,
    temperatura: c.temperature,
    puntaje: c.score,
    resumen: c.summary,
    motivo: c.closedReason,
    cerradoPor: c.closedBy,
    cerradoEn: c.closedAt,
    ultimoMensaje: c.lead.whatsappMessages[0] ?? null,
    borradorPendiente: c.lead.agentSuggestions.length > 0,
    actualizado: c.updatedAt,
  })
  return NextResponse.json({
    // Solo las que lleva el asistente solo; las de copiloto ya tienen asesora.
    atendiendo: conversaciones.filter(c => c.status === 'ACTIVA' && c.automatic).map(fila),
    seguimiento: conversaciones.filter(c => c.status === 'SEGUIMIENTO' && c.automatic).map(fila),
    derivados: conversaciones.filter(c => c.status === 'DERIVADA').map(fila),
    apartados: conversaciones.filter(c => c.status === 'DESCARTADA').map(fila),
  })
}
