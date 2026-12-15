import { NextRequest, NextResponse } from 'next/server'
import { exigirSesion } from '@/lib/agente/permisos'
import { generarSugerencia } from '@/lib/agente/flujo'
import { ErrorAgente } from '@/lib/agente/motor'

// Pide al asistente un borrador nuevo (por ejemplo, un seguimiento cuando el lead no ha respondido).
export async function POST(_req: NextRequest, { params }: { params: Promise<{ leadId: string }> }) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const { leadId } = await params
  try {
    const sug = await generarSugerencia(leadId, { forzar: true })
    if (!sug) return NextResponse.json({ error: 'Este lead no tiene un proyecto con asistente configurado.' }, { status: 400 })
    return NextResponse.json({ ok: true, id: sug.id })
  } catch (e) {
    const status = e instanceof ErrorAgente ? e.status : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status })
  }
}
