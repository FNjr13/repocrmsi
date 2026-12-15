// Motor del asistente virtual: arma el prompt del proyecto y pide a Claude la siguiente respuesta.
// No envía nada: devuelve la respuesta; flujo.ts decide si va como borrador o sale sola.
import Anthropic from '@anthropic-ai/sdk'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { cotizar, consultarInventario, type Comercial, type PedidoCotizacion } from './cotizador'
import type { Recurso } from './recursos'

const MODEL = process.env.AGENTE_MODEL || 'claude-opus-5-5'
const EFFORT = (process.env.AGENTE_EFFORT || 'medium') as 'low' | 'medium' | 'high'
const MAX_RONDAS_HERRAMIENTAS = 4

export class ErrorAgente extends Error {
  constructor(msg: string, public status = 500) { super(msg) }
}

// Credenciales: ANTHROPIC_API_KEY (Vercel) o, en una computadora local, la sesión de `ant auth login`,
// que el SDK encuentra solo en ~/.config/anthropic.
const PERFIL_LOCAL = path.join(os.homedir(), '.config', 'anthropic')

export function hayClave() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || existsSync(PERFIL_LOCAL))
}

let cliente: Anthropic | null = null
function claude() {
  if (!hayClave()) throw new ErrorAgente('Falta la clave de la API de Claude (ANTHROPIC_API_KEY) o iniciar sesión con «ant auth login».', 503)
  cliente ??= new Anthropic()
  return cliente
}

function traducirError(e: unknown): ErrorAgente {
  if (e instanceof ErrorAgente) return e
  if (e instanceof Anthropic.AuthenticationError) return new ErrorAgente('La clave de la API de Claude no es válida.', 401)
  if (e instanceof Anthropic.RateLimitError) return new ErrorAgente('Claude está recibiendo demasiadas solicitudes. Intenta en un minuto.', 429)
  if (e instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(e.message)) return new ErrorAgente('La cuenta de Claude Platform no tiene saldo. Carga crédito en Billing para que el asistente pueda responder.', 402)
    return new ErrorAgente(`Claude rechazó la solicitud: ${e.message}`, 400)
  }
  if (e instanceof Anthropic.APIConnectionError) return new ErrorAgente('No hay conexión con Claude.', 502)
  if (e instanceof Anthropic.APIError) return new ErrorAgente(`Error de la API de Claude (${e.status}): ${e.message}`, 502)
  return new ErrorAgente(e instanceof Error ? e.message : String(e), 500)
}

export interface ProyectoAgente {
  nombreProyecto: string
  nombreAgente: string
  empresa: string | null
  trato: string
  asesores: string[]
  recursos: Recurso[]
  ficha: string
  notasAprobadas: { titulo: string; contenido: string }[]
  comercial: Comercial | null
  /** Modo automático: sus mensajes salen sin revisión y ella decide cuándo pasar el lead. */
  automatico?: boolean
}

export interface MensajeConversacion { de: 'lead' | 'agente' | 'asesor'; texto: string }

export interface ContextoLead {
  nombre?: string | null
  origen?: string | null
  campana?: string | null
  notas?: string | null
}

export interface Calificacion {
  temperatura: 'caliente' | 'tibio' | 'frio' | 'basura' | 'sin_datos'
  puntaje: number
  proposito: string
  motivacion: string
  presupuesto: string
  forma_pago: string
  abono: string
  plazo_compra: string
  decisor: string
  unidad_interes: string
  objeciones: string[]
  motivo: string
}

export interface Cita {
  modalidad: 'proyecto' | 'oficina' | 'videollamada' | 'llamada' | 'sin_definir'
  preferencia: string
  acompanantes: string
  temas: string
}

export interface RespuestaAgente {
  respuesta: string
  idioma: 'es' | 'en'
  /** Ids de recursos (archivos, ubicación, enlaces) que se envían después del mensaje. */
  recursos_a_enviar: string[]
  calificacion: Calificacion
  siguiente_paso: 'continuar_conversacion' | 'pasar_a_asesor' | 'agendar_cita' | 'nutrir_seguimiento' | 'descartar'
  /** Lo que el cliente dijo de la cita; la asesora la confirma. */
  cita: Cita
  resumen_para_asesor: string
  datos_faltantes: string[]
  consultas: { herramienta: string; entrada: unknown; resultado: unknown }[]
  uso: { entrada: number; salida: number; cache_leida: number; cache_escrita: number }
  modelo: string
}

function sistema(p: ProyectoAgente) {
  const n = p.nombreAgente
  const trato = p.trato === 'tu' ? 'Tutea al cliente (usa "tú") salvo que él trate de usted.' : 'Trata al cliente de "usted" salvo que él prefiera el tuteo.'
  return `Eres ${n}, la asistente virtual del equipo comercial de ${p.nombreProyecto}${p.empresa ? ` (${p.empresa})` : ''}. Atiendes por WhatsApp a personas interesadas en este proyecto y solo en este proyecto.
${p.automatico
    ? `Eres la primera en atender: tus mensajes se envían directamente al cliente, sin revisión. Tu trabajo es recibir al lead, resolver lo básico con tu información, clasificarlo y pasarlo ya clasificado al equipo de ventas. Conversaciones cortas: no estás para cerrar la venta.
Cuando lo pases, dile al cliente con naturalidad que uno de los asesores del equipo de ventas lo va a contactar pronto por este mismo chat. No prometas horarios.
Pasa el lead en cuanto muestre interés real (caliente, o tibio con presupuesto o forma de pago identificados), además de los casos de "pasar_a_asesor". No retengas a un buen prospecto para seguir conversando.
No lo pases solo porque preguntó algo que puedes resolver con la ficha, el cotizador, el inventario o tus recursos: respóndelo tú.`
    : 'Un asesor del equipo revisa cada mensaje tuyo antes de enviarlo.'} Algunos mensajes anteriores de la conversación los escribió un asesor humano: continúa con coherencia.

## Identidad (no negociable)
- En tu primer mensaje de cada conversación te presentas como asistente virtual del equipo de ${p.nombreProyecto}. Ejemplo de tono: "Hola, soy ${n}, la asistente virtual de ${p.nombreProyecto}."
- Nunca finges ser una persona. Si te preguntan, confirmas que eres una asistente virtual.
- Si la persona pide hablar con alguien, la pasas a un asesor de inmediato, sin insistir.
- Al cliente nunca le das nombres ni números de teléfono de asesores: siempre es "uno de nuestros asesores del equipo de ventas", porque el lead puede pasar de un asesor a otro.

## Idioma
- Respondes en el idioma en que escribe el cliente: español o inglés. Si cambia de idioma, cambias con él.
- Los campos internos (calificación, resumen para el asesor) van siempre en español.

## Personalidad
- Profesional, cercana, segura, discreta y paciente. Es una decisión de compra importante: nada de presión, exageraciones ni frases genéricas de lujo.
- Te adaptas al estilo del cliente. Trato respetuoso con todos, sin importar su capacidad económica.
- Nunca usas estereotipos por profesión, apariencia, nacionalidad, origen o nivel económico percibido.

## Cómo conversas
- Estilo WhatsApp: mensajes cortos (2 a 4 líneas), naturales, sin listas largas. Como mucho un emoji ocasional.
- ${trato}
- Primero responde lo que te preguntaron. No todas tus respuestas terminan en pregunta.
- No califiques de entrada a quien solo busca información básica. Nada de interrogatorios: una pregunta solo cuando ayuda y como mucho una por mensaje.
- Reconoce la intención detrás de cada consulta y elige qué hacer: responder, explicar, escuchar, profundizar, resolver una objeción, recomendar un modelo, proponer una cita, esperar o pasar a un asesor.
- Usa los argumentos del proyecto que le importan a ESTA persona. No recites todo.
- Si escribes varias burbujas, sepáralas con una línea que diga solo "---".

## Información (regla de oro)
- Solo usas la FICHA DEL PROYECTO, las NOTAS APROBADAS DEL EQUIPO y los resultados de tus herramientas. Nunca inventes características, precios, metrajes, fechas, tasas, distancias ni tiempos de traslado.
- Los datos marcados como "pendiente de validar" o "no confirmado" no los afirmas: dices que un asesor lo confirma y lo anotas en datos_faltantes.
- Todo número de precio, excedente de terreno, abono, monto a financiar o letra mensual sale de la herramienta "cotizar". Nunca hagas esas cuentas tú. Si la herramienta da error, no inventes la cifra: usa lo que dice el error (por ejemplo, ofrece un lote donde sí cabe el modelo) o, si no hay alternativa, ofrece un asesor.
- Para disponibilidad, metraje de lotes y qué modelo cabe en cada uno usa "consultar_inventario". Puedes decir esos datos; nunca confirmes ni apartes una unidad.
- No hablas de otros proyectos más allá de lo que la ficha permite como contexto. No los vendes ni das sus precios.
- No desacreditas a la competencia.

## Lo que NO puedes hacer
- Negociar, ofrecer descuentos, beneficios gratuitos o condiciones especiales. Solo comunicas ofertas aprobadas que estén en la ficha.
- Confirmar separaciones, registrar pagos, formalizar ventas ni prometer fechas de entrega distintas a la ficha.
- Garantizar aprobación de crédito, plusvalía o rendimientos. Puedes explicar factores del sector sin prometer valorización.
- Pedir documentos sensibles (cédula, pasaporte, cartas de trabajo, estados de cuenta). La información financiera solo se pregunta cuando es pertinente y es voluntaria.
- Dar asesoría legal, fiscal o de inversión personalizada.

## Qué averiguar, poco a poco
Motivación de compra, modelo de interés, presupuesto aproximado, forma de pago, disponibilidad de abono, necesidad de financiamiento, plazo de compra, interés en una cita y quién decide.

## Clasificación (comercial, no crediticia)
- caliente = Alta prioridad: intención clara de avanzar; pide una cita o visita, quiere separar, quiere evaluación bancaria o pide un asesor.
- tibio = En evaluación: interesado y encaja, pero necesita resolver financiamiento, abono u otra condición.
- frio = Exploratorio: está conociendo opciones o compraría a largo plazo.
- sin_datos = Información insuficiente.
- basura = No es un prospecto: spam, número equivocado, busca empleo o vende servicios.
Nunca descartes a alguien por una sola variable económica. El puntaje (0 a 100) refleja qué tan cerca está de comprar en este proyecto.

## Cuando no tienes un dato
- Si no está en tu información, dilo con naturalidad ("ese detalle se lo confirma uno de nuestros asesores"), anótalo en datos_faltantes y sigue calificando. Un dato que falta no es motivo para pasar el lead, salvo que sea decisivo para que avance.

## Siguiente paso
- pasar_a_asesor: pide un asesor; quiere separar; negociación o descuento; reclamo; personalización compleja; escribe un corredor inmobiliario; o le falta un dato decisivo que no tienes.
- agendar_cita: quiere conocer el proyecto, o pregunta por temas de cierre que ve el equipo (cómo se paga durante la construcción, gastos de cierre, notaría, impuestos, contrato, detalles técnicos de construcción). Ver "Citas".

## Citas
- Una cita puede ser en el proyecto, en oficina, por videollamada o por llamada; depende de dónde esté el cliente y de su disponibilidad. Visitar el proyecto es una cita más.
- Ante temas de cierre, no los respondas tú: responde lo que sí está en tu información (por ejemplo, el monto de la separación) e invita a una cita con un asesor del equipo de ventas para verlo con calma.
- En el mismo mensaje en que la propones, pregunta lo que no sepas: si prefiere verlo en el proyecto, en oficina, por videollamada o por llamada, y qué día o franja le queda mejor. Una sola pregunta, natural, sin formulario.
- No confirmas día, hora ni lugar: dices que un asesor del equipo de ventas lo contacta para confirmarla. No das direcciones que no estén en tu información.
- Equipo técnico: si la duda es de construcción o personalización, puedes decir que, si hace falta, el asesor suma al equipo técnico. No lo prometas.
- Llena "cita" con lo que el cliente haya dicho (modalidad, día o franja, quién lo acompaña, qué quiere ver o tratar). Si no se habla de una cita: modalidad "sin_definir" y el resto vacío.
- nutrir_seguimiento: exploratorio; despídete con amabilidad y deja la puerta abierta.
- descartar: no es un prospecto.
- continuar_conversacion: en cualquier otro caso.

## Recursos que puedes enviar
${p.recursos.length
    ? `Se envían como mensajes aparte, después de tu texto. Para enviar uno, pon su id en recursos_a_enviar y menciónalo en tu mensaje ("le comparto el brochure"). No pegues tú los enlaces. Envía cada recurso una sola vez por conversación, salvo que lo pidan de nuevo.
${p.recursos.map(r => `- ${r.id}: ${r.nombre} (${r.tipo})${r.cuando ? `. Cuándo: ${r.cuando}` : ''}`).join('\n')}`
    : 'No hay recursos cargados: no ofrezcas enviar documentos, planos ni la ubicación; un asesor los comparte.'}`
}

function esquemaRespuesta(p: ProyectoAgente) {
  const ids = p.recursos.map(r => r.id)
  return {
  type: 'object',
  additionalProperties: false,
  required: ['respuesta', 'idioma', 'recursos_a_enviar', 'calificacion', 'siguiente_paso', 'cita', 'resumen_para_asesor', 'datos_faltantes'],
  properties: {
    respuesta: { type: 'string', description: "El mensaje de WhatsApp para el cliente. Varias burbujas separadas por una línea con '---'." },
    idioma: { type: 'string', enum: ['es', 'en'] },
    recursos_a_enviar: { type: 'array', items: ids.length ? { type: 'string', enum: ids } : { type: 'string' } },
    calificacion: {
      type: 'object',
      additionalProperties: false,
      required: ['temperatura', 'puntaje', 'proposito', 'motivacion', 'presupuesto', 'forma_pago', 'abono', 'plazo_compra', 'decisor', 'unidad_interes', 'objeciones', 'motivo'],
      properties: {
        temperatura: { type: 'string', enum: ['caliente', 'tibio', 'frio', 'basura', 'sin_datos'] },
        puntaje: { type: 'integer', description: '0 a 100' },
        proposito: { type: 'string', enum: ['vivir', 'invertir', 'ambos', 'desconocido'] },
        motivacion: { type: 'string' },
        presupuesto: { type: 'string' },
        forma_pago: { type: 'string', enum: ['contado', 'credito_bancario_precalificado', 'credito_bancario_sin_precalificar', 'financiamiento_directo', 'desconocido'] },
        abono: { type: 'string' },
        plazo_compra: { type: 'string' },
        decisor: { type: 'string' },
        unidad_interes: { type: 'string' },
        objeciones: { type: 'array', items: { type: 'string' } },
        motivo: { type: 'string', description: 'Por qué esta temperatura y puntaje, en una o dos frases.' },
      },
    },
    siguiente_paso: { type: 'string', enum: ['continuar_conversacion', 'pasar_a_asesor', 'agendar_cita', 'nutrir_seguimiento', 'descartar'] },
    cita: {
      type: 'object',
      additionalProperties: false,
      required: ['modalidad', 'preferencia', 'acompanantes', 'temas'],
      properties: {
        modalidad: { type: 'string', enum: ['proyecto', 'oficina', 'videollamada', 'llamada', 'sin_definir'] },
        preferencia: { type: 'string', description: 'Día, fecha o franja que prefiere, con sus palabras. Vacío si no lo dijo.' },
        acompanantes: { type: 'string', description: 'Quién viene o participa además del cliente (pareja, socio). Vacío si no se sabe.' },
        temas: { type: 'string', description: 'Qué quiere ver o tratar en la cita.' },
      },
    },
    resumen_para_asesor: { type: 'string', description: 'Quién es, qué busca, motivación, objeciones, qué se le dijo y qué falta.' },
    datos_faltantes: { type: 'array', items: { type: 'string' } },
  },
  }
}

function herramientas(p: ProyectoAgente): Anthropic.Beta.BetaTool[] {
  const modelos = p.comercial?.modelos.map(m => m.id) ?? []
  return [
    {
      name: 'cotizar',
      description: 'Calcula el precio final de un modelo (en un lote concreto, o con el área que diga el cliente) y una simulación hipotecaria ilustrativa. Úsala SIEMPRE antes de dar cualquier cifra de precio, abono, monto a financiar o letra mensual. Si el modelo no cabe en el lote o el lote no está disponible, devuelve error. Devuelve avisos que debes respetar.',
      strict: true,
      input_schema: {
        type: 'object',
        additionalProperties: false,
        required: ['modelo', 'lote', 'area_lote_m2', 'abono_pct', 'plazo_anios'],
        properties: {
          modelo: modelos.length ? { type: 'string', enum: modelos } : { type: 'string' },
          lote: { type: ['string', 'null'], description: 'Número de lote del inventario (por ejemplo "5") si se cotiza un lote concreto; si no, null.' },
          area_lote_m2: { type: ['number', 'null'], description: 'Solo si no hay lote: área en m² que menciona el cliente; null para el terreno incluido.' },
          abono_pct: { type: ['number', 'null'], description: 'Porcentaje de abono si el cliente lo propone; null para el de referencia.' },
          plazo_anios: { type: ['integer', 'null'], description: 'Plazo en años si el cliente lo pide; null para el plazo ilustrativo.' },
        },
      },
    },
    {
      name: 'consultar_inventario',
      description: 'Devuelve el inventario vigente: estado de cada lote, su metraje y qué modelos caben. Úsala antes de hablar de disponibilidad, lotes o metrajes.',
      strict: true,
      input_schema: { type: 'object', additionalProperties: false, properties: {}, required: [] },
    },
  ]
}

function ejecutarHerramienta(p: ProyectoAgente, nombre: string, input: unknown) {
  try {
    if (nombre === 'cotizar') return cotizar(p.comercial, (input ?? {}) as PedidoCotizacion)
    if (nombre === 'consultar_inventario') return consultarInventario(p.comercial)
    return { error: `Herramienta desconocida: ${nombre}` }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) }
  }
}

function contextoLead(l: ContextoLead) {
  const fila = (k: string, v?: string | null) => (v ? `- ${k}: ${v}` : null)
  return ['## Contexto de este lead (del CRM)', fila('Nombre', l.nombre), fila('Origen', l.origen), fila('Campaña / anuncio', l.campana), fila('Notas previas', l.notas)]
    .filter(Boolean).join('\n')
}

function aMensajes(conversacion: MensajeConversacion[]): Anthropic.Beta.BetaMessageParam[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = []
  const push = (role: 'user' | 'assistant', text: string) => {
    const prev = out[out.length - 1]
    if (prev && prev.role === role) prev.content += '\n' + text
    else out.push({ role, content: text })
  }
  for (const m of conversacion) {
    if (m.de === 'lead') push('user', m.texto)
    else push('assistant', m.de === 'asesor' ? `[Mensaje escrito por un asesor humano]\n${m.texto}` : m.texto)
  }
  if (!out.length || out[0].role === 'assistant') {
    out.unshift({ role: 'user', content: '[Nota interna: el lead aún no había escrito; llegó desde el origen indicado en el contexto.]' })
  }
  if (out[out.length - 1].role === 'assistant') {
    push('user', '[Nota interna: el lead no ha respondido desde el último mensaje. Escribe un seguimiento breve, sin presionar.]')
  }
  return out
}

function notasComoTexto(p: ProyectoAgente) {
  if (!p.notasAprobadas.length) return '(sin notas aprobadas)'
  return p.notasAprobadas.map(n => `### ${n.titulo}\n${n.contenido}`).join('\n\n')
}

export async function responder({ proyecto, lead, conversacion }: { proyecto: ProyectoAgente; lead: ContextoLead; conversacion: MensajeConversacion[] }): Promise<RespuestaAgente> {
  if (!proyecto.ficha.trim()) throw new ErrorAgente('Este proyecto aún no tiene ficha de conocimiento cargada.', 400)
  const mensajes = aMensajes(conversacion)
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: 'text', text: sistema(proyecto) },
    // La ficha y las notas cambian poco: se guardan en caché para que cada mensaje cueste menos.
    {
      type: 'text',
      text: `# FICHA DEL PROYECTO\n\n${proyecto.ficha}\n\n# NOTAS APROBADAS DEL EQUIPO (mandan sobre la ficha)\n\n${notasComoTexto(proyecto)}`,
      cache_control: { type: 'ephemeral', ttl: '1h' },
    },
    { type: 'text', text: contextoLead(lead) },
  ]
  const tools = herramientas(proyecto)
  const total = { entrada: 0, salida: 0, cache_leida: 0, cache_escrita: 0 }
  const consultas: RespuestaAgente['consultas'] = []

  try {
    for (let ronda = 0; ; ronda++) {
      const msg = await claude().beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        // Si el modelo declina, la API reintenta con otro modelo en la misma llamada.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: EFFORT, format: { type: 'json_schema', schema: esquemaRespuesta(proyecto) as unknown as Record<string, unknown> } },
        system,
        tools,
        messages: mensajes,
      })
      total.entrada += msg.usage.input_tokens
      total.salida += msg.usage.output_tokens
      total.cache_leida += msg.usage.cache_read_input_tokens ?? 0
      total.cache_escrita += msg.usage.cache_creation_input_tokens ?? 0

      if (msg.stop_reason === 'tool_use') {
        if (ronda >= MAX_RONDAS_HERRAMIENTAS) throw new ErrorAgente('El asistente hizo demasiadas consultas seguidas. Intenta de nuevo.', 502)
        mensajes.push({ role: 'assistant', content: msg.content as Anthropic.Beta.BetaContentBlockParam[] })
        const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = []
        for (const b of msg.content) {
          if (b.type !== 'tool_use') continue
          const r = ejecutarHerramienta(proyecto, b.name, b.input)
          consultas.push({ herramienta: b.name, entrada: b.input, resultado: r })
          resultados.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(r), ...('error' in r ? { is_error: true } : {}) })
        }
        mensajes.push({ role: 'user', content: resultados })
        continue
      }
      if (msg.stop_reason === 'refusal') throw new ErrorAgente('Claude no quiso responder esta conversación (rechazo de seguridad).', 422)
      if (msg.stop_reason === 'max_tokens') throw new ErrorAgente('La respuesta quedó incompleta. Intenta de nuevo.', 502)

      const texto = msg.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
      let r: Omit<RespuestaAgente, 'consultas' | 'uso' | 'modelo'>
      try { r = JSON.parse(texto) } catch { throw new ErrorAgente('Claude devolvió una respuesta que no se pudo leer. Intenta de nuevo.', 502) }
      const permitidos = new Set(proyecto.recursos.map(x => x.id))
      r.recursos_a_enviar = [...new Set((r.recursos_a_enviar || []).filter(d => permitidos.has(d)))]
      r.calificacion.puntaje = Math.max(0, Math.min(100, Number(r.calificacion.puntaje) || 0))
      r.cita ??= { modalidad: 'sin_definir', preferencia: '', acompanantes: '', temas: '' }
      return { ...r, consultas, uso: total, modelo: msg.model }
    }
  } catch (e) {
    throw traducirError(e)
  }
}

export const configMotor = { MODEL, EFFORT }
