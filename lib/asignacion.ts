import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

// Solo se asignan leads a personas del equipo de ventas, no a gerencia, analítica ni apoyo.
// Si el proyecto tiene una lista de asesores (configuración del asistente), se reparte solo entre ellos.
const ROLES_NO_ASIGNABLES = ['GERENCIA', 'DIRECCIÓN', 'DIRECCION', 'ANALÍTICA', 'ANALITICA', 'COMMUNITY', 'OPERATIVO']

/**
 * Asesor para un lead nuevo: entre quienes ya llevan leads de ese proyecto, el que tiene
 * menos activos en él; si nadie lleva el proyecto, el asesor de ventas con menos leads activos.
 */
export async function asignarAsesorAutomatico(
  projectId: string | null,
  db: Prisma.TransactionClient = prisma,
): Promise<string | null> {
  const todos = await db.agent.findMany({
    where: { isActive: true },
    include: {
      leads: {
        where: { stage: { notIn: ['GANADO', 'PERDIDO'] } },
        select: { id: true, projectId: true },
      },
    },
    orderBy: { name: 'asc' },
  })

  const ventas = todos.filter(a => !ROLES_NO_ASIGNABLES.includes(a.role.toUpperCase()) && a.department !== 'GERENCIA' && a.department !== 'APOYO')
  // Si nadie cumple el filtro (roles con otros nombres), se mantiene el comportamiento anterior
  // para que ningún lead quede sin asesor.
  const agents = ventas.length > 0 ? ventas : todos
  if (agents.length === 0) return null

  if (projectId) {
    const lista = (await db.agentProjectConfig.findUnique({ where: { projectId }, select: { advisorIds: true } }))?.advisorIds ?? []
    const elegidos = todos.filter(a => lista.includes(a.id))
    if (elegidos.length > 0) {
      const delProyecto = (a: (typeof elegidos)[number]) => a.leads.filter(l => l.projectId === projectId).length
      return elegidos.sort((a, b) => delProyecto(a) - delProyecto(b) || a.leads.length - b.leads.length)[0].id
    }

    const delProyecto = (a: (typeof agents)[number]) => a.leads.filter(l => l.projectId === projectId).length
    const conProyecto = agents.filter(a => delProyecto(a) > 0)
    if (conProyecto.length > 0) {
      return conProyecto.sort((a, b) => delProyecto(a) - delProyecto(b))[0].id
    }
  }

  return agents.sort((a, b) => a.leads.length - b.leads.length)[0].id
}
