import { NextResponse } from 'next/server'
import { getSession } from '@/lib/session'
import { isAdminRole, type SessionPayload } from '@/lib/auth'

/** Quién puede cambiar la configuración y aprobar lo que aprende el asistente. */
export function puedeSupervisar(s: SessionPayload) {
  return !s.isGuest && (isAdminRole(s.role) || s.role.toUpperCase().includes('GERENCIA'))
}

export async function exigirSesion(opts: { supervisor?: boolean } = {}): Promise<SessionPayload | NextResponse> {
  const s = await getSession()
  if (!s) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  if (opts.supervisor && !puedeSupervisar(s)) {
    return NextResponse.json({ error: 'Solo gerencia o administración pueden hacer esto' }, { status: 403 })
  }
  return s
}
