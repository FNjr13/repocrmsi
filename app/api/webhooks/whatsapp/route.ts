import { NextRequest, NextResponse, after } from 'next/server'
import { prisma } from '@/lib/db'
import { verificarFirmaMeta, tokenVerificacionValido } from '@/lib/meta-signature'
import type { Prisma } from '@prisma/client'
import { buscarLeadPorTelefono, bloquearTelefono, telefonoInternacional } from '@/lib/telefono'
import { asignarAsesorAutomatico } from '@/lib/asignacion'
import { notify } from '@/lib/notifications'
import { alRecibirMensaje } from '@/lib/agente/flujo'

// El asistente espera unos segundos y luego redacta o responde: la función debe poder durar más.
export const maxDuration = 300

// Webhook verification (GET)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get('hub.mode')
  const token = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  // El verify token es a nivel de App de Meta (un solo webhook para todas las líneas):
  // vale el de la variable de entorno o el de cualquier línea configurada, nunca el valor
  // por defecto del esquema, que es público.
  const configs = await prisma.whatsAppConfig.findMany({ select: { verifyToken: true } })
  const deLineas = configs.map(c => c.verifyToken).filter(t => t && t !== 'wh_verify_token')
  const valido = tokenVerificacionValido(token, 'WHATSAPP_VERIFY_TOKEN') || (!!token && deLineas.includes(token))

  if (mode === 'subscribe' && valido) {
    return new NextResponse(challenge, { status: 200 })
  }
  return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
}

type Referral = {
  source_url?: string
  source_id?: string
  source_type?: string
  headline?: string
  ctwa_clid?: string
}

type WhatsAppPayload = {
  object?: string
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { phone_number_id?: string }
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>
        messages?: Array<{
          id: string
          from: string
          type: string
          text?: { body: string }
          timestamp: string
          referral?: Referral
        }>
      }
    }>
  }>
}

// Incoming messages (POST)
export async function POST(req: NextRequest) {
  const raw = await req.text()
  const firma = verificarFirmaMeta(raw, req.headers.get('x-hub-signature-256'))
  if (!firma.ok) {
    console.warn('[WhatsApp Webhook] Rechazado:', firma.motivo)
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: WhatsAppPayload
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (body.object !== 'whatsapp_business_account') {
    return NextResponse.json({ ok: true })
  }

  // Meta espera un 200 rápido. after() mantiene viva la función hasta terminar el proceso
  // (una promesa suelta puede cortarse en Vercel al enviar la respuesta).
  after(() => procesarMensajes(body).catch(e => console.error('[WhatsApp Webhook] Error procesando:', e)))
  return NextResponse.json({ ok: true })
}

async function procesarMensajes(body: WhatsAppPayload) {
  const leadsConMensaje = new Set<string>()
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const phoneNumberId = change.value?.metadata?.phone_number_id
      const receivingConfig = phoneNumberId
        ? await prisma.whatsAppConfig.findUnique({ where: { phoneNumberId } })
        : null
      // Si esta línea atiende un proyecto con asistente, los leads nuevos quedan en ese proyecto.
      const agenteDeLaLinea = phoneNumberId
        ? await prisma.agentProjectConfig.findUnique({ where: { whatsappLineId: phoneNumberId }, select: { projectId: true, mode: true, enabled: true } })
        : null
      const proyectoDeLaLinea = agenteDeLaLinea?.projectId ?? null
      // En modo automático el asistente atiende primero: la asesora se asigna cuando le pasa el lead.
      const atiendeElAsistente = !!agenteDeLaLinea?.enabled && agenteDeLaLinea.mode === 'AUTOMATICO'
      const contactos = change.value?.contacts ?? []

      for (const msg of change.value?.messages ?? []) {
        // Evitar duplicados (Meta reintenta envíos)
        const existing = await prisma.whatsAppMessage.findUnique({ where: { waMsgId: msg.id } })
        if (existing) continue

        const content = msg.type === 'text' ? (msg.text?.body ?? '') : `[${msg.type}]`
        const nombrePerfil = contactos.find(c => c.wa_id === msg.from)?.profile?.name?.trim()

        // Buscar o crear el lead bajo un bloqueo por teléfono (evita leads duplicados).
        const { lead, esNuevo } = await prisma.$transaction(async tx => {
          await bloquearTelefono(tx, msg.from)
          const existente = await buscarLeadPorTelefono(msg.from, tx)
          if (existente) {
            if (!existente.projectId && proyectoDeLaLinea) {
              await tx.lead.update({ where: { id: existente.id }, data: { projectId: proyectoDeLaLinea } })
            }
            return { lead: existente, esNuevo: false }
          }
          const creado = await crearLeadDesdeWhatsApp(tx, msg.from, nombrePerfil, msg.referral, receivingConfig?.agentId ?? null, proyectoDeLaLinea, atiendeElAsistente)
          return { lead: creado, esNuevo: true }
        })

        if (esNuevo) await avisarLeadNuevo(lead, msg.referral)

        try {
          await prisma.whatsAppMessage.create({
            data: {
              leadId: lead.id,
              agentId: receivingConfig?.agentId ?? null,
              direction: 'INBOUND',
              content,
              type: msg.type,
              status: 'RECEIVED',
              waMsgId: msg.id,
            },
          })
        } catch (e) {
          // Dos entregas simultáneas del mismo mensaje: la segunda choca con waMsgId único.
          if ((e as { code?: string })?.code === 'P2002') continue
          throw e
        }

        if (!esNuevo) {
          await notify({
            type: 'NEW_LEAD',
            title: '💬 Mensaje WhatsApp recibido',
            message: content.slice(0, 60),
            leadId: lead.id,
          })
        }

        leadsConMensaje.add(lead.id)
      }
    }
  }
  // Si el proyecto tiene el asistente activo, atiende a cada lead una sola vez (aunque mande varios mensajes).
  await Promise.all([...leadsConMensaje].map(id => alRecibirMensaje(id)))
}

async function crearLeadDesdeWhatsApp(
  tx: Prisma.TransactionClient,
  from: string,
  nombrePerfil: string | undefined,
  referral: Referral | undefined,
  agenteDeLaLinea: string | null,
  projectId: string | null,
  sinAsignar = false,
) {
  const [firstName, ...resto] = (nombrePerfil || 'Contacto WhatsApp').split(/\s+/)
  const desdeAnuncio = referral?.source_type === 'ad'
  const agentId = agenteDeLaLinea ?? (sinAsignar ? null : await asignarAsesorAutomatico(projectId, tx))

  const lead = await tx.lead.create({
    data: {
      firstName,
      lastName: resto.join(' '),
      phone: telefonoInternacional(from),
      source: desdeAnuncio ? 'META' : 'WHATSAPP',
      stage: 'NUEVO',
      agentId,
      projectId,
      utmSource: desdeAnuncio ? 'meta' : null,
      utmMedium: desdeAnuncio ? 'click_to_whatsapp' : null,
      utmCampaign: desdeAnuncio ? (referral?.source_id ?? null) : null,
    },
    select: { id: true, agentId: true, projectId: true, firstName: true, lastName: true },
  })

  await tx.activity.create({
    data: { leadId: lead.id, type: 'NOTA', description: `Lead creado automáticamente al recibir un WhatsApp de un número nuevo. Origen: ${describirOrigen(referral)}.` },
  })
  return lead
}

function describirOrigen(referral: Referral | undefined) {
  return referral?.source_type === 'ad'
    ? `Anuncio que abre WhatsApp${referral?.headline ? ` («${referral.headline}»)` : ''}${referral?.source_id ? ` · anuncio ${referral.source_id}` : ''}${referral?.source_url ? ` · ${referral.source_url}` : ''}`
    : 'Escribió directamente por WhatsApp'
}

async function avisarLeadNuevo(lead: { id: string; firstName?: string; lastName?: string }, referral: Referral | undefined) {
  const desdeAnuncio = referral?.source_type === 'ad'
  await notify({
    type: 'NEW_LEAD',
    title: '💬 Nuevo lead por WhatsApp',
    message: `${lead.firstName ?? ''} ${lead.lastName ?? ''}`.trim() + (desdeAnuncio ? ' — desde un anuncio' : ''),
    leadId: lead.id,
  })
}
