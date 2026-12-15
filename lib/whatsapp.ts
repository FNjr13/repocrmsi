import { prisma } from '@/lib/db'

// Elige qué línea de WhatsApp usar para enviar: la de la asesora que tiene la
// sesión abierta, si no la del agente asignado al lead, si no la línea
// general/compartida (agentId null).
export async function resolveWhatsAppConfig(sessionAgentId: string | null | undefined, leadAgentId?: string | null) {
  const candidateIds = [sessionAgentId, leadAgentId].filter((id): id is string => !!id)

  if (candidateIds.length > 0) {
    const own = await prisma.whatsAppConfig.findFirst({
      where: { agentId: { in: candidateIds }, isActive: true },
    })
    if (own) return own
  }

  return prisma.whatsAppConfig.findFirst({ where: { agentId: null, isActive: true } })
}

// Solo para pruebas locales se puede apuntar a otro servidor.
const GRAPH_URL = process.env.WHATSAPP_GRAPH_URL || 'https://graph.facebook.com'

export class ErrorEnvio extends Error {
  constructor(msg: string, public status: number) { super(msg) }
}

/**
 * Envía un mensaje de texto por WhatsApp a un lead, lo guarda y registra la actividad.
 * `author` distingue lo que escribió una persona de lo que redactó el asistente virtual.
 */
export async function enviarWhatsApp(opts: {
  leadId: string
  message: string
  type?: string
  sessionAgentId?: string | null
  author?: 'HUMANO' | 'AGENTE'
  /** Línea por la que debe salir (la del proyecto); si no, se elige como siempre. */
  phoneNumberId?: string | null
  /** El asistente lo envió solo, sin aprobación (modo automático). */
  automatico?: boolean
  /** Archivo o ubicación; `message` queda como descripción en el historial. */
  media?:
    | { type: 'document'; link: string; filename: string; caption?: string }
    | { type: 'location'; latitude: number; longitude: number; name?: string; address?: string }
}) {
  const { leadId, message, type = 'text', sessionAgentId, author = 'HUMANO', phoneNumberId, automatico, media } = opts
  const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { phone: true, agentId: true } })
  if (!lead) throw new ErrorEnvio('Lead not found', 404)

  const config = (phoneNumberId && (await prisma.whatsAppConfig.findFirst({ where: { phoneNumberId, isActive: true } })))
    || (await resolveWhatsAppConfig(sessionAgentId, lead.agentId))
  if (!config) throw new ErrorEnvio('WhatsApp not configured', 503)

  // Normalize phone (remove spaces, dashes; ensure leading +)
  const phone = lead.phone.replace(/[\s\-()]/g, '').replace(/^00/, '+').replace(/^(?!\+)/, '+')

  let waMsgId: string | null = null
  let status = 'SENT'
  try {
    const waRes = await fetch(`${GRAPH_URL}/v19.0/${config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(
        media?.type === 'document'
          ? { messaging_product: 'whatsapp', to: phone, type: 'document', document: { link: media.link, filename: media.filename, ...(media.caption ? { caption: media.caption } : {}) } }
          : media?.type === 'location'
            ? { messaging_product: 'whatsapp', to: phone, type: 'location', location: { latitude: media.latitude, longitude: media.longitude, ...(media.name ? { name: media.name } : {}), ...(media.address ? { address: media.address } : {}) } }
            : { messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: message } },
      ),
    })
    const waData = (await waRes.json()) as { messages?: Array<{ id: string }> }
    waMsgId = waData.messages?.[0]?.id ?? null
    if (!waRes.ok) status = 'FAILED'
  } catch {
    status = 'FAILED'
  }

  const msg = await prisma.whatsAppMessage.create({
    data: {
      leadId,
      agentId: config.agentId,
      direction: 'OUTBOUND',
      content: message,
      type,
      status,
      author,
      waMsgId: waMsgId ?? `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    },
  })

  await prisma.activity.create({
    data: {
      leadId,
      type: 'WHATSAPP',
      description: `WhatsApp enviado${automatico ? ' (enviado automáticamente por el asistente)' : author === 'AGENTE' ? ' (redactado por el asistente, aprobado por un asesor)' : ''}: ${message.slice(0, 80)}${message.length > 80 ? '...' : ''}`,
    },
  })
  return { messageId: msg.id, status }
}
