import { NextRequest, NextResponse } from 'next/server'
import { exigirSesion } from '@/lib/agente/permisos'
import { cargarProyectoAgente } from '@/lib/agente/flujo'
import { responder, ErrorAgente, type MensajeConversacion } from '@/lib/agente/motor'

// Simulador: conversar con el asistente sin WhatsApp y sin guardar nada.
export async function POST(req: NextRequest) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { projectId, conversacion, origen } = (await req.json()) as { projectId?: string; conversacion?: MensajeConversacion[]; origen?: string }
  if (!projectId) return NextResponse.json({ error: 'Falta el proyecto' }, { status: 400 })
  const cargado = await cargarProyectoAgente(projectId)
  if (!cargado) return NextResponse.json({ error: 'Este proyecto no tiene asistente configurado' }, { status: 404 })
  const conv = (Array.isArray(conversacion) ? conversacion : []).slice(-60).map(m => ({
    de: m.de === 'lead' ? 'lead' : 'agente',
    texto: String(m.texto ?? '').slice(0, 4000),
  })) as MensajeConversacion[]
  try {
    const r = await responder({ proyecto: cargado.proyecto, lead: { nombre: 'Cliente de prueba', origen: origen || 'Simulador' }, conversacion: conv })
    return NextResponse.json(r)
  } catch (e) {
    const status = e instanceof ErrorAgente ? e.status : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status })
  }
}
