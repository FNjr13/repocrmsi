import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'

// Aprobar o rechazar lo que el asistente aprendería. Al aprobar se puede ajustar el texto.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await exigirSesion({ supervisor: true })
  if (s instanceof NextResponse) return s
  const { id } = await params
  const { status, title, content } = (await req.json()) as { status?: string; title?: string; content?: string }
  if (status !== 'APROBADO' && status !== 'RECHAZADO' && status !== 'PENDIENTE') {
    return NextResponse.json({ error: 'Estado no válido' }, { status: 400 })
  }
  const item = await prisma.agentKnowledgeItem.update({
    where: { id },
    data: {
      status,
      ...(title?.trim() ? { title: title.trim().slice(0, 120) } : {}),
      ...(content?.trim() ? { content: content.trim().slice(0, 5000) } : {}),
      reviewedBy: s.name,
      reviewedAt: new Date(),
    },
  })
  return NextResponse.json(item)
}
