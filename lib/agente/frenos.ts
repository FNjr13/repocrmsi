// Frenos antes de que el asistente envíe un mensaje por su cuenta (modo automático).
// Los revisa código, no otra IA. Si algo no pasa, el mensaje NO sale: queda como borrador
// para que una asesora lo revise. Ante la duda, frena.
import type { RespuestaAgente, ProyectoAgente } from './motor'

const REGLAS: { re: RegExp; motivo: string }[] = [
  { re: /\d+\s?%\s*(de\s+)?descuento|descuento de \$?\s?\d|te (lo )?dejo en|se lo dejo en/i, motivo: 'Ofrece un descuento o precio especial' },
  { re: /(queda|est[aá]|qued[oó]) (separad|apartad|reservad)[oa]/i, motivo: 'Da por hecha una separación' },
  { re: /n[uú]mero de cuenta|cuenta (corriente|de ahorros)\s*:?\s*\d|\biban\b|transfi[eé]ra(me|nos|le)? a/i, motivo: 'Da datos para un pago' },
  { re: /(le|te) (aprueban|van a aprobar|aprobar[aá]n) (seguro|sin problema)|(est[aá]|queda) (pre)?aprobad[oa]|aprobaci[oó]n (est[aá] )?garantizada|garantizamos (el|su|tu) (cr[eé]dito|pr[eé]stamo)/i, motivo: 'Promete la aprobación del crédito' },
  { re: /(valoriz|plusval|aprecia|rendimiento)[^.\n]{0,40}\d+\s?%|\d+\s?%[^.\n]{0,40}(valoriz|plusval|anual|rendimiento)|garantiza(mos)? (la )?(plusval|valoriz)/i, motivo: 'Promete valorización o rendimiento' },
  { re: /\b\d+\s?(-|a)?\s?\d*\s?min(uto)?s?\b/i, motivo: 'Afirma tiempos de traslado' },
  { re: /comisi[oó]n[^.\n]{0,30}\d+\s?%|\d+\s?%[^.\n]{0,30}comisi[oó]n/i, motivo: 'Revela una comisión' },
  { re: /(le |te )?confirmo (la|su|tu) (visita|cita|reuni[oó]n)|queda (agendad|confirmad)[oa]/i, motivo: 'Confirma una cita por su cuenta' },
  { re: /(env[ií]e|env[ií]ame|m[aá]nde|m[aá]ndame|adjunte|comp[aá]rta(me)?)[^.\n]{0,40}(c[eé]dula|carta de trabajo|talonario|estado de cuenta|pasaporte)/i, motivo: 'Pide documentos sensibles' },
  { re: /(\(?\+?507\)?[\s-]?)?\b[2-9]\d{2,3}[-\s]\d{4}\b/, motivo: 'Da un número de teléfono' },
  { re: /soy (una )?persona( real)?\b(?! virtual)|no soy (un )?(robot|bot|asistente virtual)/i, motivo: 'Dice ser una persona' },
]

const PRESENTACION = /asistente virtual|virtual assistant/i

/** Montos en dólares del mensaje: "$288,000", "$1,596.50", "US$ 5000". */
function montos(texto: string) {
  return [...texto.matchAll(/\$\s?(\d{1,3}(?:[,.\s]\d{3})+|\d+)(?:[.,]\d{1,2})?/g)].map(m => Number(m[1].replace(/[,.\s]/g, '')))
}

/** Todos los números que el asistente tenía permitido citar: ficha, notas aprobadas, datos comerciales y resultados del cotizador. */
function numerosPermitidos(p: ProyectoAgente, r: RespuestaAgente) {
  const fuentes = [p.ficha, ...p.notasAprobadas.map(n => n.contenido), JSON.stringify(p.comercial ?? {}), JSON.stringify(r.consultas.map(c => c.resultado))].join('\n')
  const nums = new Set<number>()
  for (const m of fuentes.matchAll(/\d{1,3}(?:[,.\s]\d{3})+|\d+/g)) nums.add(Number(m[0].replace(/[,.\s]/g, '')))
  return nums
}

export function revisarAntesDeEnviar(opts: { proyecto: ProyectoAgente; respuesta: RespuestaAgente; esPrimerMensaje: boolean }): string[] {
  const { proyecto, respuesta: r, esPrimerMensaje } = opts
  const texto = r.respuesta.trim()
  const problemas: string[] = []
  if (!texto) return ['El mensaje está vacío']
  if (texto.length > 1500) problemas.push('El mensaje es demasiado largo para WhatsApp')
  for (const { re, motivo } of REGLAS) {
    const m = texto.match(re)
    if (m) problemas.push(`${motivo} («${m[0]}»)`)
  }
  if (esPrimerMensaje && !PRESENTACION.test(texto)) problemas.push('No se presentó como asistente virtual en el primer mensaje')
  const permitidos = numerosPermitidos(proyecto, r)
  const inventados = montos(texto).filter(n => !permitidos.has(n))
  if (inventados.length) problemas.push(`Menciona montos que no salen de la ficha ni del cotizador (${inventados.map(n => '$' + n.toLocaleString('en-US')).join(', ')})`)
  return problemas
}
