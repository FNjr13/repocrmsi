// Cotizador y simulador hipotecario. Los números los calcula este código, nunca el modelo:
// el asistente solo puede citar lo que estas funciones devuelven.

export interface Modelo {
  id: string
  nombre: string
  precioBase: number
  construccionM2: number | null
  recamaras: number | null
  banos: string | null
  terrenoIncluidoM2: number
  estado: string
}
export interface Lote {
  lote: string
  /** disponible, separado, vendido, casa_modelo, por_confirmar */
  estado: string
  areaM2: number | null
  /** Ids de los modelos que caben en el lote; null = no se sabe todavía. */
  modelos: string[] | null
  nota: string | null
}
export interface Comercial {
  moneda: string
  modelos: Modelo[]
  precioM2Adicional: number | null
  separacion: number | null
  entrega: string | null
  inventario: { total: number | null; disponibles: number | null; lotes: Lote[]; nota: string | null; actualizado: string | null } | null
  financiamiento: {
    entidad: string
    estado: string
    abonoPct: number
    tasaAnualPct: number
    plazoIlustrativoAnios: number
    plazoMaximoAnios: number | null
    ingresoReferencia: number | null
    nota: string | null
  } | null
}

export class ErrorComercial extends Error {}

const redondear = (n: number) => Math.round(n)

/** Letra mensual de capital + intereses (sistema francés). */
export function letraMensual(monto: number, tasaAnualPct: number, anios: number) {
  const n = anios * 12
  const r = tasaAnualPct / 100 / 12
  if (r === 0) return monto / n
  return (monto * r) / (1 - (1 + r) ** -n)
}

const num = (v: unknown, nombre: string, { min = 0, max = Infinity } = {}) => {
  const n = Number(v)
  if (v === '' || v === null || !Number.isFinite(n) || n < min || n > max) throw new ErrorComercial(`Dato comercial no válido: ${nombre}.`)
  return n
}
const opt = (v: unknown, nombre: string, lim?: { min?: number; max?: number }) => (v == null ? null : num(v, nombre, lim))
const str = (v: unknown, max: number) => (v == null || v === '' ? null : String(v).slice(0, max))

type Raw = Record<string, unknown>

/** Valida y normaliza los datos comerciales que el equipo carga para un proyecto. */
export function validarComercial(c: unknown): Comercial | null {
  if (c == null) return null
  if (typeof c !== 'object' || Array.isArray(c)) throw new ErrorComercial('Los datos comerciales deben ser un objeto JSON.')
  const o = c as Raw
  const modelos = Array.isArray(o.modelos) ? (o.modelos as Raw[]) : []
  if (!modelos.length) throw new ErrorComercial('Agrega al menos un modelo en los datos comerciales.')
  const ids = new Set<string>()
  const out: Comercial = {
    moneda: String(o.moneda || 'USD').slice(0, 8),
    modelos: modelos.slice(0, 20).map((m, i) => {
      const id = String(m.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30)
      if (!id || ids.has(id)) throw new ErrorComercial(`El modelo ${i + 1} necesita un id único (por ejemplo "oasis").`)
      ids.add(id)
      return {
        id,
        nombre: String(m.nombre || id).slice(0, 80),
        precioBase: num(m.precioBase, `precioBase de ${id}`, { min: 1 }),
        construccionM2: opt(m.construccionM2, `construccionM2 de ${id}`),
        recamaras: opt(m.recamaras, `recamaras de ${id}`),
        banos: str(m.banos, 10),
        terrenoIncluidoM2: num(m.terrenoIncluidoM2 ?? 0, `terrenoIncluidoM2 de ${id}`),
        estado: String(m.estado || 'confirmado').slice(0, 40),
      }
    }),
    precioM2Adicional: opt(o.precioM2Adicional, 'precioM2Adicional'),
    separacion: opt(o.separacion, 'separacion'),
    entrega: str(o.entrega, 300),
    inventario: null,
    financiamiento: null,
  }
  if (o.inventario && typeof o.inventario === 'object') {
    const inv = o.inventario as Raw
    out.inventario = {
      total: opt(inv.total, 'inventario.total'),
      disponibles: opt(inv.disponibles, 'inventario.disponibles'),
      lotes: (Array.isArray(inv.lotes) ? (inv.lotes as Raw[]) : []).slice(0, 200).map(l => ({
        lote: String(l.lote ?? '').slice(0, 20),
        estado: String(l.estado || 'por_confirmar').slice(0, 40),
        areaM2: opt(l.areaM2, `área del lote ${String(l.lote)}`),
        modelos: Array.isArray(l.modelos)
          ? (l.modelos as unknown[]).map(x => String(x).toLowerCase()).map(id => {
              if (!ids.has(id)) throw new ErrorComercial(`El lote ${String(l.lote)} menciona el modelo "${id}", que no existe.`)
              return id
            })
          : null,
        nota: str(l.nota, 300),
      })),
      nota: str(inv.nota, 500),
      actualizado: str(inv.actualizado, 40),
    }
  }
  if (o.financiamiento && typeof o.financiamiento === 'object') {
    const f = o.financiamiento as Raw
    out.financiamiento = {
      entidad: String(f.entidad || 'Banco').slice(0, 80),
      estado: String(f.estado || 'por_confirmar').slice(0, 40),
      abonoPct: num(f.abonoPct, 'financiamiento.abonoPct', { max: 100 }),
      tasaAnualPct: num(f.tasaAnualPct, 'financiamiento.tasaAnualPct', { max: 30 }),
      plazoIlustrativoAnios: num(f.plazoIlustrativoAnios, 'financiamiento.plazoIlustrativoAnios', { min: 1, max: 40 }),
      plazoMaximoAnios: opt(f.plazoMaximoAnios, 'financiamiento.plazoMaximoAnios', { min: 1, max: 40 }),
      ingresoReferencia: opt(f.ingresoReferencia, 'financiamiento.ingresoReferencia'),
      nota: str(f.nota, 500),
    }
  }
  return out
}

export interface PedidoCotizacion {
  modelo: string
  lote?: string | null
  area_lote_m2?: number | null
  abono_pct?: number | null
  plazo_anios?: number | null
}

/** Cotiza un modelo. Todos los montos en la moneda del proyecto, redondeados a la unidad. */
export function cotizar(c: Comercial | null, q: PedidoCotizacion) {
  if (!c) return { error: 'Este proyecto no tiene datos comerciales cargados. No cotices; pasa la consulta a un asesor.' }
  const m = c.modelos.find(x => x.id === String(q.modelo || '').toLowerCase())
  if (!m) return { error: `No existe el modelo "${q.modelo}". Modelos: ${c.modelos.map(x => x.id).join(', ')}.` }

  const avisos: string[] = []
  let precioFinal = m.precioBase
  let terreno = null
  // Lote concreto: el área y la compatibilidad salen del inventario cargado, no del cliente.
  let areaPedida = q.area_lote_m2
  let loteInfo = null
  if (q.lote != null && String(q.lote).trim()) {
    const nombre = String(q.lote).trim().replace(/^lote\s*/i, '')
    const l = c.inventario?.lotes.find(x => x.lote.toLowerCase() === nombre.toLowerCase())
    if (!l) return { error: `El lote "${q.lote}" no está en el inventario cargado. No lo cotices; consulta el inventario.` }
    if (l.estado !== 'disponible') return { error: `El lote ${l.lote} no está disponible (${l.estado.replace(/_/g, ' ')}). Ofrece otro lote disponible.` }
    if (l.modelos && !l.modelos.includes(m.id)) {
      const caben = l.modelos.map(id => c.modelos.find(x => x.id === id)?.nombre ?? id)
      return { error: `La ${m.nombre} no cabe en el lote ${l.lote}. ${caben.length ? `Caben: ${caben.join(', ')}.` : 'Ningún modelo confirmado para ese lote.'}` }
    }
    if (l.modelos == null) avisos.push(`No está confirmado qué modelos caben en el lote ${l.lote}; un asesor lo confirma.`)
    if (l.areaM2 == null) avisos.push(`El metraje del lote ${l.lote} no está cargado: la cotización usa el terreno incluido.`)
    areaPedida = l.areaM2
    loteInfo = { lote: l.lote, areaM2: l.areaM2, nota: l.nota }
  }
  if (areaPedida != null) {
    const area = Number(areaPedida)
    if (!Number.isFinite(area) || area <= 0 || area > 100000) return { error: 'El área del lote no es válida.' }
    const excedente = Math.max(0, area - m.terrenoIncluidoM2)
    if (area < m.terrenoIncluidoM2) avisos.push(`Un lote menor a ${m.terrenoIncluidoM2} m² no tiene precio definido; no lo cotices y consúltalo con un asesor.`)
    if (excedente > 0 && c.precioM2Adicional == null) return { error: 'No hay precio aprobado por m² adicional de terreno. Pasa la consulta a un asesor.' }
    const costoExcedente = redondear(excedente * (c.precioM2Adicional || 0))
    precioFinal = m.precioBase + costoExcedente
    terreno = { areaLoteM2: area, incluidoM2: m.terrenoIncluidoM2, excedenteM2: excedente, precioM2Adicional: c.precioM2Adicional, costoExcedente }
    if (!loteInfo) avisos.push('Cotización referencial con el área que indicó el cliente: el metraje real de cada lote y qué modelo cabe en él salen del inventario.')
  }

  let financiamiento = null
  const f = c.financiamiento
  if (f) {
    const abonoPct = q.abono_pct == null ? f.abonoPct : Number(q.abono_pct)
    const plazo = q.plazo_anios == null ? f.plazoIlustrativoAnios : Number(q.plazo_anios)
    if (!Number.isFinite(abonoPct) || abonoPct < 0 || abonoPct >= 100) return { error: 'El porcentaje de abono no es válido.' }
    if (!Number.isInteger(plazo) || plazo < 1 || plazo > 40) return { error: 'El plazo debe ser un número entero de años.' }
    if (abonoPct < f.abonoPct) avisos.push(`${f.entidad} indicó un abono de referencia de ${f.abonoPct}%; un abono menor no está confirmado.`)
    if (f.plazoMaximoAnios != null && plazo > f.plazoMaximoAnios) avisos.push(`El plazo supera el máximo informado (${f.plazoMaximoAnios} años).`)
    if (f.plazoMaximoAnios == null && plazo !== f.plazoIlustrativoAnios) avisos.push('El plazo máximo del banco no está confirmado.')
    const abono = redondear((precioFinal * abonoPct) / 100)
    const monto = precioFinal - abono
    financiamiento = {
      entidad: f.entidad,
      estado: f.estado,
      abonoPct, abono, montoFinanciar: monto,
      tasaAnualPct: f.tasaAnualPct, plazoAnios: plazo,
      letraMensual: redondear(letraMensual(monto, f.tasaAnualPct, plazo)),
      incluye: 'capital e intereses',
      noIncluye: ['seguros', 'gastos bancarios y de cierre', 'personalizaciones'],
    }
    avisos.push(`Simulación ilustrativa con condiciones ${f.estado === 'confirmado' ? 'confirmadas' : 'preliminares, aún no confirmadas'} de ${f.entidad}. No es una aprobación de crédito.`)
  }

  return {
    moneda: c.moneda,
    modelo: { id: m.id, nombre: m.nombre, precioBase: m.precioBase, construccionM2: m.construccionM2, recamaras: m.recamaras, banos: m.banos, terrenoIncluidoM2: m.terrenoIncluidoM2 },
    lote: loteInfo,
    terreno,
    precioFinal,
    separacion: c.separacion,
    financiamiento,
    avisos,
  }
}

/** Lo que el asistente puede decir del inventario: resumen sin inventar lotes que nadie confirmó. */
export function consultarInventario(c: Comercial | null) {
  if (!c?.inventario) return { error: 'No hay inventario cargado. No afirmes disponibilidad; pasa la consulta a un asesor.' }
  const inv = c.inventario
  const nombreModelo = (id: string) => c.modelos.find(x => x.id === id)?.nombre ?? id
  return {
    total: inv.total,
    disponibles: inv.disponibles,
    lotes: inv.lotes.map(l => ({
      lote: l.lote,
      estado: l.estado,
      areaM2: l.areaM2,
      modelosQueCaben: l.modelos ? l.modelos.map(nombreModelo) : 'sin confirmar',
      nota: l.nota,
    })),
    nota: inv.nota,
    actualizado: inv.actualizado,
    regla: 'Puedes decir el metraje de cada lote y qué modelos caben según esta lista. Para el precio de un lote usa cotizar con ese lote. No confirmes ni apartes lotes: la separación la formaliza un asesor.',
  }
}
