import { redirect } from 'next/navigation'
import { prisma } from '@/lib/db'
import { getSession } from '@/lib/session'
import { puedeSupervisar } from '@/lib/agente/permisos'
import { hayClave, configMotor } from '@/lib/agente/motor'
import AsistenteClient from '@/components/asistente/AsistenteClient'

export const dynamic = 'force-dynamic'

function haceDias(n: number) {
  return new Date(Date.now() - n * 24 * 3600 * 1000)
}

export default async function AsistentePage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const hace30 = haceDias(30)
  const [proyectos, asesores, configs, porEstado] = await Promise.all([
    prisma.project.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.agent.findMany({ where: { isActive: true }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
    prisma.agentProjectConfig.findMany({ select: { projectId: true, enabled: true, agentName: true } }),
    prisma.agentSuggestion.groupBy({ by: ['status'], where: { createdAt: { gte: hace30 } }, _count: true }),
  ])

  return (
    <AsistenteClient
      proyectos={proyectos}
      asesores={asesores}
      resumenConfigs={configs}
      estadisticas={Object.fromEntries(porEstado.map(e => [e.status, e._count]))}
      supervisor={puedeSupervisar(session)}
      hayClave={hayClave()}
      modelo={configMotor.MODEL}
    />
  )
}
