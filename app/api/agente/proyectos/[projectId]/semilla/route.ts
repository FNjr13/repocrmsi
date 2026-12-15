import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'
import { validarComercial } from '@/lib/agente/cotizador'
import { validarRecursos } from '@/lib/agente/recursos'
import { ALTOS_DE_CASA_MIA } from '@/lib/agente/plantillas/altos-de-casa-mia'

// Carga los datos de la plantilla (brief de SIDCA + brochure) en la configuración del proyecto (queda desactivado hasta que alguien lo active).
export async function POST(_req: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const s = await exigirSesion({ supervisor: true })
  if (s instanceof NextResponse) return s
  const { projectId } = await params

  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } })
  if (!project) return NextResponse.json({ error: 'Proyecto no encontrado' }, { status: 404 })
  const existente = await prisma.agentProjectConfig.findUnique({ where: { projectId }, select: { knowledge: true } })
  if (existente?.knowledge.trim()) {
    return NextResponse.json({ error: 'Este proyecto ya tiene ficha. Edítala desde el panel en vez de cargar la plantilla.' }, { status: 409 })
  }

  const t = ALTOS_DE_CASA_MIA
  const asesores = await prisma.agent.findMany({ where: { isActive: true }, select: { id: true, name: true } })
  const advisorIds = asesores.filter(a => t.asesores.some(n => a.name.toLowerCase().includes(n.toLowerCase()))).map(a => a.id)
  const datos = {
    company: t.empresa,
    formality: t.trato,
    knowledge: t.ficha,
    commercial: validarComercial(t.comercial) as object,
    resources: validarRecursos(t.recursos) as object[],
    advisorIds,
  }
  const config = await prisma.agentProjectConfig.upsert({
    where: { projectId },
    create: { projectId, ...datos },
    update: datos,
  })
  await prisma.agentKnowledgeItem.create({
    data: { configId: config.id, kind: 'NOTA', title: 'Reglas del equipo (brief SIDCA + brochure)', content: t.reglas, status: 'APROBADO', createdBy: 'brief SIDCA', reviewedBy: s.name, reviewedAt: new Date() },
  })
  return NextResponse.json({ ok: true, asesoresEncontrados: asesores.filter(a => advisorIds.includes(a.id)).map(a => a.name) })
}
