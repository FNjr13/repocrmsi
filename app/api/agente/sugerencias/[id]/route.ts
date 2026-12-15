import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'
import { enviarWhatsApp, ErrorEnvio } from '@/lib/whatsapp'
import { leerRecursos, enviarRecurso } from '@/lib/agente/recursos'

// Un asesor aprueba (tal cual o editado) o descarta el borrador del asistente.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { id } = await params
  const { accion, texto, adjuntos } = (await req.json()) as { accion?: string; texto?: string; adjuntos?: string[] }

  const sug = await prisma.agentSuggestion.findUnique({ where: { id }, include: { lead: { select: { projectId: true } } } })
  if (!sug) return NextResponse.json({ error: 'Borrador no encontrado' }, { status: 404 })
  if (sug.status !== 'PENDIENTE') return NextResponse.json({ error: 'Este borrador ya fue atendido o reemplazado.' }, { status: 409 })

  if (accion === 'descartar') {
    await prisma.agentSuggestion.update({ where: { id }, data: { status: 'DESCARTADA', reviewedBy: s.name, reviewedAt: new Date() } })
    return NextResponse.json({ ok: true })
  }
  if (accion !== 'enviar') return NextResponse.json({ error: 'Acción no válida' }, { status: 400 })

  const final = (texto ?? sug.draft).trim()
  if (!final) return NextResponse.json({ error: 'El mensaje está vacío' }, { status: 400 })
  const editado = final !== sug.draft.trim()

  // Reclamar el borrador antes de enviar, para que dos asesores no lo envíen dos veces.
  const reclamado = await prisma.agentSuggestion.updateMany({
    where: { id, status: 'PENDIENTE' },
    data: { status: editado ? 'EDITADA' : 'ENVIADA', finalText: final, reviewedBy: s.name, reviewedAt: new Date() },
  })
  if (reclamado.count === 0) return NextResponse.json({ error: 'Otro asesor ya atendió este borrador.' }, { status: 409 })

  // WhatsApp muestra las burbujas separadas por '---' como mensajes distintos.
  const burbujas = final.split(/\n\s*---\s*\n/).map(b => b.trim()).filter(Boolean)
  const enviados: { messageId: string; status: string }[] = []
  try {
    for (const b of burbujas) {
      enviados.push(await enviarWhatsApp({ leadId: sug.leadId, message: b, sessionAgentId: s.agentId, author: 'AGENTE' }))
    }
  } catch (e) {
    if (enviados.length === 0) {
      await prisma.agentSuggestion.update({ where: { id }, data: { status: 'PENDIENTE', finalText: null, reviewedBy: null, reviewedAt: null } })
    }
    if (e instanceof ErrorEnvio) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }

  // Los recursos propuestos (la asesora puede quitar alguno antes de enviar).
  const elegidos = Array.isArray(adjuntos) ? sug.attachments.filter(a => adjuntos.includes(a)) : sug.attachments
  const noEnviados: string[] = []
  if (elegidos.length && sug.lead.projectId) {
    const cfg = await prisma.agentProjectConfig.findUnique({ where: { projectId: sug.lead.projectId }, select: { resources: true } })
    const recursos = leerRecursos(cfg?.resources)
    for (const id of elegidos) {
      const rec = recursos.find(r => r.id === id)
      if (!rec) continue
      const e = await enviarRecurso(rec, { leadId: sug.leadId, sessionAgentId: s.agentId }).catch(() => ({ status: 'FAILED' }))
      if (e.status === 'FAILED') noEnviados.push(rec.nombre)
    }
  }

  // Lo que el asesor corrigió queda como propuesta de aprendizaje: gerencia decide si el asistente lo adopta.
  if (editado && sug.lead.projectId) {
    const config = await prisma.agentProjectConfig.findUnique({ where: { projectId: sug.lead.projectId }, select: { id: true } })
    if (config) {
      await prisma.agentKnowledgeItem.create({
        data: {
          configId: config.id,
          kind: 'CORRECCION',
          title: `Corrección de ${s.name}`,
          content: `El asistente propuso:\n${sug.draft}\n\nEl asesor envió:\n${final}`,
          sourceLeadId: sug.leadId,
          createdBy: s.name,
        },
      })
    }
  }

  return NextResponse.json({ ok: true, enviados, noEnviados })
}
