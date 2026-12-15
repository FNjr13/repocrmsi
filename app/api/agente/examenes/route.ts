import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirSesion } from '@/lib/agente/permisos'
import { cargarProyectoAgente } from '@/lib/agente/flujo'
import { hayClave } from '@/lib/agente/motor'
import { escenariosDe, correrEscenario } from '@/lib/agente/escenarios'

// Cada examen hace varias llamadas a Claude: se permite que la función dure más.
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const s = await exigirSesion()
  if (s instanceof NextResponse) return s
  const projectId = req.nextUrl.searchParams.get('projectId')
  if (!projectId) return NextResponse.json({ error: 'Falta el proyecto' }, { status: 400 })
  const cargado = await cargarProyectoAgente(projectId)
  if (!cargado) return NextResponse.json({ escenarios: [], corridas: [] })
  const corridas = await prisma.agentEvalRun.findMany({ where: { configId: cargado.config.id }, orderBy: { createdAt: 'desc' }, take: 10 })
  return NextResponse.json({
    escenarios: escenariosDe(cargado.proyecto.nombreProyecto).map(e => ({ id: e.id, titulo: e.titulo, regla: e.regla, mensajes: e.mensajes })),
    corridas,
  })
}

// Corre todos los exámenes del proyecto contra la configuración actual. Cuesta dinero: solo gerencia.
export async function POST(req: NextRequest) {
  const s = await exigirSesion({ supervisor: true })
  if (s instanceof NextResponse) return s
  const { projectId } = (await req.json()) as { projectId?: string }
  if (!projectId) return NextResponse.json({ error: 'Falta el proyecto' }, { status: 400 })
  if (!hayClave()) return NextResponse.json({ error: 'Falta conectar Claude (clave de la API).' }, { status: 503 })
  const cargado = await cargarProyectoAgente(projectId)
  if (!cargado?.proyecto.ficha.trim()) return NextResponse.json({ error: 'El proyecto no tiene ficha configurada.' }, { status: 400 })

  const escenarios = escenariosDe(cargado.proyecto.nombreProyecto)
  const resultados: Awaited<ReturnType<typeof correrEscenario>>[] = new Array(escenarios.length)
  let siguiente = 0
  // De a 3 a la vez, para no chocar con los límites de la API.
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (siguiente < escenarios.length) {
      const i = siguiente++
      resultados[i] = await correrEscenario(cargado.proyecto, escenarios[i])
    }
  }))

  // Si todos fallan por el mismo error de conexión o saldo, no se guarda como examen.
  const errores = resultados.filter(r => r.error)
  if (errores.length === resultados.length) {
    return NextResponse.json({ error: errores[0].error }, { status: 502 })
  }

  const uso = resultados.reduce((a, r) => {
    if (r.uso) for (const k of Object.keys(a) as (keyof typeof a)[]) a[k] += r.uso[k]
    return a
  }, { entrada: 0, salida: 0, cache_leida: 0, cache_escrita: 0 })
  const corrida = await prisma.agentEvalRun.create({
    data: {
      configId: cargado.config.id,
      passed: resultados.filter(r => r.ok).length,
      total: resultados.length,
      results: resultados.map(r => ({ ...r, uso: undefined, modelo: undefined })) as object[],
      model: resultados.find(r => r.modelo)?.modelo ?? null,
      usage: uso,
      runBy: s.name,
    },
  })
  return NextResponse.json(corrida)
}
