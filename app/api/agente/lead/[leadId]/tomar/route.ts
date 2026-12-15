import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion, puedeSupervisar } from '@/lib/agente/permisos'
import { tomarControl } from '@/lib/agente/flujo'

// Una persona toma el lead y el asistente deja de atenderlo.
// `repartir` (solo gerencia): rescatar un lead apartado y asignarlo a la asesora que le toca.
export async function POST(req: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { leadId } = await params
  const { repartir } = (await req.json().catch(() => ({}))) as { repartir?: boolean }
  if (repartir && !puedeSupervisar(s)) return NextResponse.json({ error: 'Solo gerencia puede rescatar y repartir leads.' }, { status: 403 })

  const conv = await prisma.agentConversation.findUnique({ where: { leadId }, select: { status: true } })
  if (!conv) return NextResponse.json({ error: 'El asistente no atiende este lead.' }, { status: 404 })
  if (conv.status === 'DERIVADA') return NextResponse.json({ error: 'Este lead ya lo atiende una persona.' }, { status: 409 })

  const r = await tomarControl(leadId, {
    agentId: s.agentId,
    nombre: s.name,
    repartir: Boolean(repartir),
    motivo: conv.status === 'DESCARTADA' ? 'Rescatado de los no potables' : 'Tomó el control de la conversación',
  })
  if (!r) return NextResponse.json({ error: 'Lead no encontrado' }, { status: 404 })
  const asesora = r.agentId ? await prisma.agent.findUnique({ where: { id: r.agentId }, select: { name: true } }) : null
  return NextResponse.json({ ok: true, asesora: asesora?.name ?? null })
}
