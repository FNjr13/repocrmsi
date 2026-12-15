import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion, puedeSupervisar } from '@/lib/agente/permisos'

// Cualquier asesor puede proponer algo que el asistente debería saber; queda pendiente hasta que gerencia lo apruebe.
export async function POST(req: NextRequest) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { projectId, title, content } = (await req.json()) as { projectId?: string; title?: string; content?: string }
  if (!projectId || !title?.trim() || !content?.trim()) return NextResponse.json({ error: 'Faltan datos' }, { status: 400 })
  const config = await prisma.agentProjectConfig.findUnique({ where: { projectId }, select: { id: true } })
  if (!config) return NextResponse.json({ error: 'Este proyecto no tiene asistente configurado' }, { status: 404 })
  const supervisor = puedeSupervisar(s)
  const item = await prisma.agentKnowledgeItem.create({
    data: {
      configId: config.id,
      kind: 'NOTA',
      title: title.trim().slice(0, 120),
      content: content.trim().slice(0, 5000),
      createdBy: s.name,
      // Lo que escribe gerencia ya está aprobado; lo demás espera revisión.
      ...(supervisor ? { status: 'APROBADO', reviewedBy: s.name, reviewedAt: new Date() } : {}),
    },
  })
  return NextResponse.json(item)
}
