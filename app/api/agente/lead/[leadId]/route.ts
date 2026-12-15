import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'
import { leerRecursos } from '@/lib/agente/recursos'

// Estado del asistente para un lead: calificación, resumen y borrador pendiente.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { leadId } = await params

  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { projectId: true } })
  if (!lead) return NextResponse.json({ error: 'Lead no encontrado' }, { status: 404 })

  const [config, conversacion, pendiente, ultimoError] = await Promise.all([
    lead.projectId ? prisma.agentProjectConfig.findUnique({ where: { projectId: lead.projectId }, select: { agentName: true, enabled: true, mode: true, resources: true } }) : null,
    prisma.agentConversation.findUnique({ where: { leadId } }),
    prisma.agentSuggestion.findFirst({ where: { leadId, status: 'PENDIENTE' }, orderBy: { createdAt: 'desc' } }),
    prisma.agentSuggestion.findFirst({ where: { leadId, status: 'ERROR' }, orderBy: { createdAt: 'desc' }, select: { error: true, createdAt: true } }),
  ])

  return NextResponse.json({
    configurado: !!config,
    activo: config?.enabled ?? false,
    nombreAgente: config?.agentName ?? null,
    modo: config?.mode ?? 'COPILOTO',
    conversacion,
    sugerencia: pendiente && {
      id: pendiente.id, borrador: pendiente.draft, consultas: pendiente.toolCalls, createdAt: pendiente.createdAt, freno: pendiente.error,
      adjuntos: pendiente.attachments.map(id => ({ id, nombre: leerRecursos(config?.resources).find(r => r.id === id)?.nombre ?? id })),
    },
    error: ultimoError && (!pendiente || ultimoError.createdAt > pendiente.createdAt) ? ultimoError.error : null,
  })
}
