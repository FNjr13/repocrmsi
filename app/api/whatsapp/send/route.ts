import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { enviarWhatsApp, ErrorEnvio } from '@/lib/whatsapp'
import { alResponderPersona } from '@/lib/agente/flujo'

export async function POST(req: NextRequest) {
  const { leadId, message, type = 'text' } = await req.json()

  if (!leadId || !message) {
    return NextResponse.json({ error: 'leadId and message required' }, { status: 400 })
  }

  const session = await getSession()
  try {
    const r = await enviarWhatsApp({ leadId, message, type, sessionAgentId: session?.agentId, author: 'HUMANO' })
    // Una persona escribió a mano: si el asistente atendía este lead, se retira.
    if (r.status !== 'FAILED') await alResponderPersona(leadId, { agentId: session?.agentId, nombre: session?.name ?? 'Un asesor' })
    return NextResponse.json({ ok: true, messageId: r.messageId, status: r.status })
  } catch (e) {
    if (e instanceof ErrorEnvio) return NextResponse.json({ error: e.message }, { status: e.status })
    throw e
  }
}
