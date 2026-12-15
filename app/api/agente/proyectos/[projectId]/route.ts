import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'
import { validarComercial, ErrorComercial } from '@/lib/agente/cotizador'
import { validarRecursos, ErrorRecursos } from '@/lib/agente/recursos'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { projectId } = await params
  const config = await prisma.agentProjectConfig.findUnique({
    where: { projectId },
    include: { knowledgeItems: { orderBy: { createdAt: 'desc' }, take: 100 } },
  })
  return NextResponse.json(config)
}

// Crea o actualiza la configuración del asistente de un proyecto (solo gerencia/administración).
export async function PUT(req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const s = await exigirSesion({ supervisor: true })
  if (s instanceof NextResponse) return s
  const { projectId } = await params
  const b = (await req.json()) as Record<string, unknown>

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } })
  if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })

  let commercial: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined
  if ('commercial' in b) {
    try {
      const v = validarComercial(b.commercial)
      commercial = v ? (v as unknown as Prisma.InputJsonValue) : Prisma.DbNull
    } catch (e) {
      if (e instanceof ErrorComercial) return NextResponse.json({ error: e.message }, { status: 400 })
      throw e
    }
  }

  let resources: Prisma.InputJsonValue | undefined
  if ('resources' in b) {
    try {
      resources = validarRecursos(b.resources) as unknown as Prisma.InputJsonValue
    } catch (e) {
      if (e instanceof ErrorRecursos) return NextResponse.json({ error: e.message }, { status: 400 })
      throw e
    }
  }

  const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
  const lista = (v: unknown) => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean).slice(0, 50) : [])
  const data: Prisma.AgentProjectConfigUncheckedUpdateInput = {}
  if ('agentName' in b) data.agentName = texto(b.agentName, 40) || 'Asistente'
  if ('enabled' in b) data.enabled = Boolean(b.enabled)
  if ('mode' in b) data.mode = b.mode === 'AUTOMATICO' ? 'AUTOMATICO' : 'COPILOTO'
  if ('company' in b) data.company = texto(b.company, 120) || null
  if ('formality' in b) data.formality = b.formality === 'tu' ? 'tu' : 'usted'
  if ('whatsappLineId' in b) data.whatsappLineId = texto(b.whatsappLineId, 60) || null
  if ('advisorIds' in b) data.advisorIds = lista(b.advisorIds)
  if ('knowledge' in b) data.knowledge = texto(b.knowledge, 200_000)
  if ('documents' in b) data.documents = lista(b.documents)
  if (commercial !== undefined) data.commercial = commercial
  if (resources !== undefined) data.resources = resources

  try {
    const config = await prisma.agentProjectConfig.upsert({
      where: { projectId },
      create: { ...(data as Prisma.AgentProjectConfigUncheckedCreateInput), projectId },
      update: data,
    })
    return NextResponse.json(config)
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') {
      return NextResponse.json({ error: 'Esa línea de WhatsApp ya atiende otro proyecto.' }, { status: 409 })
    }
    throw e
  }
}
