import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

const CODIGO_PANAMA = '507'

/** Solo dígitos: "+507 6000-1234" → "50760001234". */
export function soloDigitos(telefono: string | null | undefined): string {
  return String(telefono ?? '').replace(/\D/g, '')
}

/**
 * Formas equivalentes de un número para buscarlo en la base. WhatsApp entrega el número
 * completo con código de país ("50760001234"); en Plataforma puede estar guardado con o sin
 * el 507. Se compara el número completo, nunca por terminación, para no confundir contactos.
 */
export function variantesTelefono(telefono: string | null | undefined): string[] {
  const d = soloDigitos(telefono)
  if (d.length < 7) return []
  const out = new Set([d])
  if (d.startsWith(CODIGO_PANAMA) && d.length === 11) out.add(d.slice(3))
  if (!d.startsWith(CODIGO_PANAMA) && (d.length === 8 || d.length === 7)) out.add(CODIGO_PANAMA + d)
  return [...out]
}

/** Número en formato internacional para guardar: "+50760001234". */
export function telefonoInternacional(digitosConPais: string): string {
  const d = soloDigitos(digitosConPais)
  return d ? `+${d}` : ''
}

/** Busca el lead más reciente con ese teléfono (cualquiera de sus formas). */
export async function buscarLeadPorTelefono(
  telefono: string | null | undefined,
  db: Prisma.TransactionClient = prisma,
): Promise<{ id: string; agentId: string | null; projectId: string | null } | null> {
  const variantes = variantesTelefono(telefono)
  if (variantes.length === 0) return null
  const filas = await db.$queryRaw<Array<{ id: string; agentId: string | null; projectId: string | null }>>`
    SELECT "id", "agentId", "projectId" FROM "Lead"
    WHERE regexp_replace("phone", '[^0-9]', '', 'g') = ANY(${variantes})
    ORDER BY "createdAt" DESC
    LIMIT 1`
  return filas[0] ?? null
}

/**
 * Bloquea (hasta el fin de la transacción) el trabajo sobre un teléfono, para que dos
 * mensajes casi simultáneos de un número nuevo no creen dos leads.
 */
export async function bloquearTelefono(db: Prisma.TransactionClient, telefono: string) {
  const clave = variantesTelefono(telefono).sort()[0] ?? soloDigitos(telefono)
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'telefono:' + clave}))`
}
