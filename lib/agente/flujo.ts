// Flujo del asistente cuando un lead escribe.
// · Copiloto: redacta un borrador que un asesor aprueba.
// · Automático: responde solo (si pasa los frenos), califica y, cuando toca, pasa el lead a una
//   asesora o lo aparta como no potable; desde ahí deja de atenderlo.
// El asistente solo escribe en el CRM: calificación, resumen, estado de su conversación y, al
// derivar, la asesora asignada. Nunca cambia la etapa del lead ni registra pagos.
import { prisma } from '@/lib/db'
import { notify } from '@/lib/notifications'
import { asignarAsesorAutomatico } from '@/lib/asignacion'
import { enviarWhatsApp } from '@/lib/whatsapp'
import { revisarAntesDeEnviar } from './frenos'
import { validarComercial } from './cotizador'
import { leerRecursos, enviarRecurso } from './recursos'
import { responder, ErrorAgente, hayClave, type ProyectoAgente, type MensajeConversacion, type RespuestaAgente } from './motor'

export async function cargarProyectoAgente(projectId: string): Promise<{ config: { id: string; enabled: boolean; mode: string; whatsappLineId: string | null }; proyecto: ProyectoAgente } | null> {
  const config = await prisma.agentProjectConfig.findUnique({
    where: { projectId },
    include: {
      project: { select: { name: true } },
      knowledgeItems: { where: { status: 'APROBADO' }, orderBy: { createdAt: 'asc' }, select: { title: true, content: true } },
    },
  })
  if (!config) return null
  const asesores = config.advisorIds.length
    ? await prisma.agent.findMany({ where: { id: { in: config.advisorIds }, isActive: true }, select: { name: true } })
    : []
  let comercial = null
  try { comercial = validarComercial(config.commercial) } catch { comercial = null }
  return {
    config: { id: config.id, enabled: config.enabled, mode: config.mode, whatsappLineId: config.whatsappLineId },
    proyecto: {
      nombreProyecto: config.project.name,
      nombreAgente: config.agentName,
      empresa: config.company,
      trato: config.formality,
      asesores: asesores.map(a => a.name),
      recursos: leerRecursos(config.resources),
      ficha: config.knowledge,
      notasAprobadas: config.knowledgeItems.map(k => ({ titulo: k.title, contenido: k.content })),
      comercial,
    },
  }
}

function describirOrigen(l: { source: string; utmMedium: string | null; utmCampaign: string | null }) {
  if (l.utmMedium === 'click_to_whatsapp') return `Anuncio de Meta que abre WhatsApp${l.utmCampaign ? ` (anuncio ${l.utmCampaign})` : ''}`
  return l.source
}

// Espera antes de responder, para juntar varios mensajes seguidos en una sola respuesta.
const ESPERA_MS = Number(process.env.AGENTE_ESPERA_MS ?? 20000)
// Tope de respuestas automáticas: una conversación más larga la sigue una asesora.
export const MAX_RESPUESTAS_AUTO = 15
const CERRADAS = ['DERIVADA', 'DESCARTADA']

type Lead = { id: string; firstName: string; lastName: string; projectId: string | null; agentId: string | null }

const PAGO: Record<string, string> = {
  contado: 'Contado',
  credito_bancario_precalificado: 'Crédito bancario (precalificado)',
  credito_bancario_sin_precalificar: 'Crédito bancario (sin precalificar)',
  financiamiento_directo: 'Financiamiento directo',
  desconocido: '—',
}

const MODALIDAD: Record<string, string> = {
  proyecto: 'en el proyecto',
  oficina: 'en oficina',
  videollamada: 'por videollamada',
  llamada: 'por llamada',
  sin_definir: 'modalidad por definir',
}

function textoCita(c: RespuestaAgente['cita']) {
  return [
    MODALIDAD[c.modalidad] ?? c.modalidad,
    c.preferencia.trim() ? `prefiere ${c.preferencia.trim()}` : 'día por definir',
    c.acompanantes.trim() ? `viene con ${c.acompanantes.trim()}` : null,
    c.temas.trim() ? `quiere ver: ${c.temas.trim()}` : null,
  ].filter(Boolean).join(' · ')
}

/** Tarea en la Agenda de la asesora para confirmar la cita (no es la cita: esa la agenda ella al confirmar). */
async function tareaConfirmarCita(lead: Lead, agentId: string | null, r: RespuestaAgente) {
  const yaHay = await prisma.calendarEvent.findFirst({ where: { leadId: lead.id, type: 'TAREA', status: 'PENDIENTE', title: { startsWith: 'Confirmar cita' } } })
  const datos = {
    title: `Confirmar cita con ${`${lead.firstName} ${lead.lastName}`.trim()}`,
    description: `${textoCita(r.cita)}\nLa propuso el asistente; el cliente espera que su asesora le escriba para confirmar día, hora y modalidad. Si hace falta, suma al equipo técnico.`,
    agentId,
  }
  if (yaHay) await prisma.calendarEvent.update({ where: { id: yaHay.id }, data: datos })
  else await prisma.calendarEvent.create({ data: { ...datos, type: 'TAREA', date: new Date(), allDay: true, priority: 'ALTA', status: 'PENDIENTE', leadId: lead.id, projectId: lead.projectId } })
}

/** Lo que la asesora lee al recibir el lead: la clasificación completa, sin tener que leer el chat. */
export function fichaDeTraspaso(r: Pick<RespuestaAgente, 'calificacion' | 'resumen_para_asesor' | 'datos_faltantes'> & { cita?: RespuestaAgente['cita'] }, extra: { motivo: string | null; recursosEnviados: string[] }) {
  const c = r.calificacion
  const fila = (k: string, v?: string | null) => (v && v.trim() && !['—', 'desconocido', 'no indicado', 'n/a'].includes(v.trim().toLowerCase()) ? `${k}: ${v.trim()}` : null)
  return [
    `Ficha del asistente — ${extra.motivo ?? 'lead para atender'}`,
    `Temperatura: ${c.temperatura} (${c.puntaje}/100)`,
    fila('Busca', c.unidad_interes),
    fila('Para', c.proposito === 'desconocido' ? null : c.proposito),
    fila('Motivación', c.motivacion),
    fila('Presupuesto', c.presupuesto),
    fila('Forma de pago', PAGO[c.forma_pago] ?? c.forma_pago),
    fila('Abono', c.abono),
    fila('Plazo de compra', c.plazo_compra),
    fila('Decide', c.decisor),
    c.objeciones.length ? `Objeciones: ${c.objeciones.join('; ')}` : null,
    r.cita && (r.cita.modalidad !== 'sin_definir' || r.cita.preferencia.trim()) ? `Cita: ${textoCita(r.cita)}` : null,
    extra.recursosEnviados.length ? `Se le envió: ${extra.recursosEnviados.join(', ')}` : null,
    r.datos_faltantes.length ? `Falta averiguar: ${r.datos_faltantes.join('; ')}` : null,
    `Por qué: ${c.motivo}`,
    `Resumen: ${r.resumen_para_asesor}`,
  ].filter(Boolean).join('\n')
}

/** Asigna asesora si el lead no tiene, deja nota y la notifica. */
async function avisarAsesora(lead: Lead, aviso: { titulo: string; detalle: string; nota: string }) {
  let agentId = lead.agentId
  if (!agentId) {
    agentId = await asignarAsesorAutomatico(lead.projectId)
    if (agentId) await prisma.lead.update({ where: { id: lead.id }, data: { agentId } })
  }
  await prisma.activity.create({ data: { leadId: lead.id, type: 'NOTA', description: aviso.nota.slice(0, 3000) } })
  await notify({ type: 'NEW_LEAD', title: aviso.titulo, message: `${lead.firstName} ${lead.lastName}`.trim() + ` — ${aviso.detalle}`, agentId, leadId: lead.id })
  return agentId
}

/**
 * Procesa el último mensaje del lead: redacta y, en modo automático, envía, deriva o aparta.
 * Devuelve null si no corresponde (asistente apagado, conversación ya derivada o apartada,
 * o llegó un mensaje más nuevo mientras se generaba).
 * `forzar`: un asesor pidió un borrador; siempre queda como borrador, nunca se envía solo.
 */
export async function generarSugerencia(leadId: string, opts: { forzar?: boolean } = {}) {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { id: true, firstName: true, lastName: true, source: true, utmMedium: true, utmCampaign: true, notes: true, projectId: true, agentId: true },
  })
  if (!lead?.projectId) return null
  const cargado = await cargarProyectoAgente(lead.projectId)
  if (!cargado || (!cargado.config.enabled && !opts.forzar)) return null

  const previa = await prisma.agentConversation.findUnique({ where: { leadId }, select: { status: true, automatic: true, autoReplies: true } })
  // Ya la atiende una asesora o se apartó: el asistente no vuelve a redactar solo.
  if (!opts.forzar && previa && CERRADAS.includes(previa.status)) return null
  // Atiende solo los leads que llegan sin asesora mientras el proyecto está en automático.
  const automatico = !opts.forzar && cargado.config.mode === 'AUTOMATICO' && (previa ? previa.automatic : !lead.agentId)
  if (!hayClave()) throw new ErrorAgente('Falta la clave de la API de Claude (ANTHROPIC_API_KEY) o iniciar sesión con «ant auth login».', 503)

  const historial = await prisma.whatsAppMessage.findMany({
    where: { leadId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, direction: true, content: true, author: true },
    take: 200,
  })
  const ultimo = historial[historial.length - 1] ?? null
  // Se cuenta en vez de comparar el último: dos mensajes del mismo milisegundo no tienen un orden fijo.
  // Solo mensajes del cliente: las respuestas que salen mientras tanto no cuentan.
  const totalAntes = await prisma.whatsAppMessage.count({ where: { leadId, direction: 'INBOUND' } })
  const conversacion: MensajeConversacion[] = historial.map(m => ({
    de: m.direction === 'INBOUND' ? 'lead' : m.author === 'AGENTE' ? 'agente' : 'asesor',
    texto: m.content,
  }))

  let r
  try {
    r = await responder({
      proyecto: { ...cargado.proyecto, automatico },
      lead: { nombre: `${lead.firstName} ${lead.lastName}`.trim(), origen: describirOrigen(lead), campana: lead.utmCampaign, notas: lead.notes },
      conversacion,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await prisma.agentSuggestion.create({ data: { leadId, inboundMsgId: ultimo?.id ?? null, draft: '', status: 'ERROR', error: msg } })
    throw e
  }

  // Si llegó otro mensaje mientras se generaba, este borrador ya no responde a lo último.
  const totalAhora = await prisma.whatsAppMessage.count({ where: { leadId, direction: 'INBOUND' } })
  if (totalAhora !== totalAntes && !opts.forzar) return null
  // Y si mientras tanto una persona tomó el lead, el asistente ya no interviene.
  if (!opts.forzar) {
    const ahora = await prisma.agentConversation.findUnique({ where: { leadId }, select: { status: true } })
    if (ahora && CERRADAS.includes(ahora.status) && !(previa && CERRADAS.includes(previa.status))) return null
  }

  const descartar = r.siguiente_paso === 'descartar'
  const derivar = ['pasar_a_asesor', 'agendar_cita'].includes(r.siguiente_paso) || (automatico && r.calificacion.temperatura === 'caliente')
  const frenos = automatico && !descartar
    ? revisarAntesDeEnviar({ proyecto: cargado.proyecto, respuesta: r, esPrimerMensaje: !historial.some(m => m.direction === 'OUTBOUND') })
    : []

  // Candado por lead: si dos borradores terminan a la vez, se guardan uno tras otro
  // y el segundo reemplaza al primero (nunca quedan dos pendientes).
  let sugerencia = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'agente:' + leadId}))`
    await tx.agentSuggestion.updateMany({ where: { leadId, status: 'PENDIENTE' }, data: { status: 'REEMPLAZADA' } })
    return tx.agentSuggestion.create({
      data: {
        leadId,
        inboundMsgId: ultimo?.id ?? null,
        draft: r.respuesta,
        attachments: r.recursos_a_enviar,
        toolCalls: r.consultas as object[],
        usage: r.uso,
        model: r.modelo,
        // En automático, a un no potable no se le responde: queda el borrador como registro.
        ...(automatico && descartar ? { status: 'DESCARTADA', reviewedBy: 'Asistente (no potable)', reviewedAt: new Date() } : {}),
        ...(frenos.length ? { error: `Frenado antes de enviar: ${frenos.join(' · ')}` } : {}),
      },
    })
  })

  // Envío automático
  let enviado = false
  let fallaEnvio: string | null = null
  const recursosEnviados: string[] = []
  const fallaRecursos: string[] = []
  if (automatico && !descartar && !frenos.length) {
    const reclamado = await prisma.agentSuggestion.updateMany({
      where: { id: sugerencia.id, status: 'PENDIENTE' },
      data: { status: 'AUTOMATICA', finalText: r.respuesta, reviewedBy: 'Automático', reviewedAt: new Date() },
    })
    if (reclamado.count) {
      const burbujas = r.respuesta.split(/\n\s*---\s*\n/).map(b => b.trim()).filter(Boolean)
      let salieron = 0
      try {
        for (const b of burbujas) {
          const e = await enviarWhatsApp({ leadId, message: b, author: 'AGENTE', automatico: true, phoneNumberId: cargado.config.whatsappLineId })
          if (e.status === 'FAILED') throw new Error('WhatsApp no aceptó el mensaje')
          salieron++
        }
        enviado = true
        // Después del texto, los recursos (brochure, ubicación…). Si uno falla, el texto ya salió: se avisa.
        for (const id of r.recursos_a_enviar) {
          const rec = cargado.proyecto.recursos.find(x => x.id === id)
          if (!rec) continue
          const e = await enviarRecurso(rec, { leadId, phoneNumberId: cargado.config.whatsappLineId, automatico: true }).catch(() => ({ status: 'FAILED' }))
          if (e.status === 'FAILED') fallaRecursos.push(rec.nombre)
          else recursosEnviados.push(rec.nombre)
        }
      } catch (e) {
        fallaEnvio = e instanceof Error ? e.message : String(e)
        if (salieron === 0) {
          await prisma.agentSuggestion.update({ where: { id: sugerencia.id }, data: { status: 'PENDIENTE', finalText: null, reviewedBy: null, reviewedAt: null, error: `No se pudo enviar: ${fallaEnvio}` } })
        }
      }
      sugerencia = (await prisma.agentSuggestion.findUnique({ where: { id: sugerencia.id } })) ?? sugerencia
    }
  }

  const respuestasAuto = (previa?.autoReplies ?? 0) + (enviado ? 1 : 0)
  const porLargo = automatico && enviado && !derivar && !descartar && respuestasAuto >= MAX_RESPUESTAS_AUTO
  const yaCerrada = !!previa && CERRADAS.includes(previa.status)
  const estado = yaCerrada ? previa.status
    : descartar ? 'DESCARTADA'
    : derivar || porLargo ? 'DERIVADA'
    : r.siguiente_paso === 'nutrir_seguimiento' ? 'SEGUIMIENTO'
    : 'ACTIVA'
  const cierra = !yaCerrada && CERRADAS.includes(estado)
  const motivo = descartar ? `No potable: ${r.calificacion.motivo}`
    : porLargo ? `Conversación larga (${respuestasAuto} respuestas automáticas)`
    : r.siguiente_paso === 'agendar_cita' ? `Quiere una cita${r.cita.modalidad !== 'sin_definir' ? ` (${MODALIDAD[r.cita.modalidad]})` : ''}`
    : r.siguiente_paso === 'pasar_a_asesor' ? 'El caso necesita una asesora'
    : derivar ? 'Lead de alta prioridad' : null
  const datos = {
    status: estado,
    language: r.idioma,
    temperature: r.calificacion.temperatura,
    score: r.calificacion.puntaje,
    qualification: r.calificacion as object,
    summary: r.resumen_para_asesor,
    nextStep: r.siguiente_paso,
    missingData: r.datos_faltantes,
    autoReplies: respuestasAuto,
    ...(cierra ? { closedAt: new Date(), closedBy: 'Asistente', closedReason: motivo } : {}),
  }
  await prisma.agentConversation.upsert({
    where: { leadId },
    create: { leadId, projectId: lead.projectId, automatic: automatico, ...datos },
    update: datos,
  })

  const quien = `${r.calificacion.temperatura}, ${r.calificacion.puntaje}/100`
  if (cierra && estado === 'DERIVADA') {
    // Todo lo que se le mandó en la conversación (no solo en este mensaje).
    const mandados = await prisma.whatsAppMessage.findMany({
      where: { leadId, direction: 'OUTBOUND', author: 'AGENTE', OR: [{ type: { in: ['document', 'location'] } }, { content: { startsWith: '🔗' } }] },
      select: { content: true },
    })
    const enviadosTotal = [...new Set(mandados.map(m => m.content.split('\n')[0].replace(/^(📎|📍|🔗)\s*/, '').split(' — ')[0]))]
    const cita = r.siguiente_paso === 'agendar_cita'
    const asesora = await avisarAsesora(lead, {
      titulo: cita ? '📅 Lead quiere una cita' : '🙋 Lead para atender',
      detalle: quien,
      nota: `${automatico ? 'El asistente pasa el lead' : 'El asistente recomienda pasar el lead'} a una asesora.\n${fichaDeTraspaso(r, { motivo, recursosEnviados: enviadosTotal })}`,
    })
    // La cita queda como tarea en la Agenda de la asesora: ella confirma día, hora y modalidad.
    if (cita) await tareaConfirmarCita(lead, asesora, r)
  } else if (automatico && !descartar && !enviado) {
    // Lucía no se atrevió a enviar (o WhatsApp falló): una asesora revisa el borrador.
    await avisarAsesora(lead, {
      titulo: '⚠️ El asistente necesita revisión',
      detalle: frenos.length ? frenos[0] : (fallaEnvio ?? 'no se pudo enviar'),
      nota: `Asistente: no envió su respuesta y la dejó como borrador. ${frenos.length ? frenos.join(' · ') : `Error al enviar: ${fallaEnvio}`}`,
    })
  }

  if (fallaRecursos.length) {
    await avisarAsesora(lead, {
      titulo: '⚠️ No se pudo enviar un archivo',
      detalle: fallaRecursos.join(', '),
      nota: `Asistente: respondió, pero WhatsApp no aceptó ${fallaRecursos.join(', ')}. Revisa que el enlace sea público y envíalo a mano.`,
    })
  }

  return sugerencia
}

/**
 * Una persona toma el lead: el asistente deja de atenderlo.
 * Si el lead no tiene asesora, queda con quien lo toma o, si es gerencia rescatando un no potable, se reparte.
 */
export async function tomarControl(leadId: string, opts: { agentId?: string | null; nombre: string; repartir?: boolean; motivo: string }) {
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true, firstName: true, lastName: true, projectId: true, agentId: true } })
  if (!lead) return null
  let agentId = lead.agentId
  if (!agentId) {
    agentId = opts.repartir || !opts.agentId ? await asignarAsesorAutomatico(lead.projectId) : opts.agentId
    if (agentId) await prisma.lead.update({ where: { id: leadId }, data: { agentId } })
  }
  const cierre = { status: 'DERIVADA', closedAt: new Date(), closedBy: opts.nombre, closedReason: opts.motivo }
  await prisma.agentConversation.upsert({
    where: { leadId },
    create: { leadId, projectId: lead.projectId, ...cierre },
    update: cierre,
  })
  await prisma.activity.create({ data: { leadId, type: 'NOTA', description: `${opts.nombre}: ${opts.motivo}. El asistente deja de atender este lead.` } })
  if (agentId && agentId !== opts.agentId) {
    await notify({ type: 'NEW_LEAD', title: '🙋 Lead para atender', message: `${lead.firstName} ${lead.lastName}`.trim() + ` — ${opts.motivo}`, agentId, leadId })
  }
  return { agentId }
}

/** Si una persona escribe a mano a un lead que atendía el asistente, el asistente se retira. */
export async function alResponderPersona(leadId: string, persona: { agentId?: string | null; nombre: string }) {
  const conv = await prisma.agentConversation.findUnique({ where: { leadId }, select: { status: true } })
  if (conv && !CERRADAS.includes(conv.status)) {
    await tomarControl(leadId, { agentId: persona.agentId, nombre: persona.nombre, motivo: 'Una persona respondió directamente' })
  }
}

/** Tras un mensaje entrante: espera unos segundos por si llegan más y luego procesa, sin romper el webhook. */
export async function alRecibirMensaje(leadId: string) {
  try {
    if (ESPERA_MS > 0) {
      const antes = await prisma.whatsAppMessage.count({ where: { leadId, direction: 'INBOUND' } })
      await new Promise(res => setTimeout(res, ESPERA_MS))
      // Llegó otro mensaje: la llamada de ese mensaje responde a todos juntos.
      if ((await prisma.whatsAppMessage.count({ where: { leadId, direction: 'INBOUND' } })) !== antes) return
    }
    await generarSugerencia(leadId)
  } catch (e) {
    console.error('[Asistente] No se pudo procesar el mensaje:', e instanceof Error ? e.message : e)
  }
}
