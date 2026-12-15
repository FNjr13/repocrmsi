'use client'

import { useCallback, useEffect, useState } from 'react'

interface Proyecto { id: string; name: string }
interface Asesor { id: string; name: string; role: string }
interface Item {
  id: string
  kind: string
  title: string
  content: string
  status: string
  createdBy: string | null
  reviewedBy: string | null
  createdAt: string
}
interface Config {
  id: string
  projectId: string
  agentName: string
  enabled: boolean
  mode: string
  company: string | null
  formality: string
  whatsappLineId: string | null
  advisorIds: string[]
  knowledge: string
  commercial: unknown
  documents: string[]
  resources: RecursoForm[] | null
  knowledgeItems: Item[]
}
interface RespuestaSim {
  respuesta: string
  calificacion: { temperatura: string; puntaje: number; motivo: string; objeciones: string[] }
  siguiente_paso: string
  cita?: { modalidad: string; preferencia: string; acompanantes: string; temas: string }
  resumen_para_asesor: string
  datos_faltantes: string[]
  consultas: { herramienta: string; entrada: unknown; resultado: unknown }[]
  uso: { entrada: number; salida: number; cache_leida: number }
}

const NIVELES: Record<string, string> = {
  caliente: 'Alta prioridad', tibio: 'En evaluación', frio: 'Exploratorio', sin_datos: 'Información insuficiente', basura: 'No es prospecto',
}
const PASOS: Record<string, string> = {
  pasar_a_asesor: 'Pasar a un asesor', agendar_cita: 'Agendar cita', agendar_visita: 'Agendar visita', agendar_reunion: 'Agendar reunión', nutrir_seguimiento: 'Seguimiento a futuro', descartar: 'Descartar', continuar_conversacion: 'Seguir conversando',
}

type Tab = 'bandeja' | 'config' | 'conocimiento' | 'simulador' | 'examenes' | 'resultados'

export default function AsistenteClient(props: {
  proyectos: Proyecto[]
  asesores: Asesor[]
  resumenConfigs: { projectId: string; enabled: boolean; agentName: string }[]
  estadisticas: Record<string, number>
  supervisor: boolean
  hayClave: boolean
  modelo: string
}) {
  const { proyectos, asesores, supervisor } = props
  const inicial = props.resumenConfigs[0]?.projectId ?? proyectos[0]?.id ?? ''
  const [projectId, setProjectId] = useState(inicial)
  const [tab, setTab] = useState<Tab>('bandeja')
  const [config, setConfig] = useState<Config | null>(null)
  const [cargando, setCargando] = useState(false)

  const cargar = useCallback(async () => {
    if (!projectId) return
    setCargando(true)
    try {
      const r = await fetch(`/api/agente/proyectos/${projectId}`)
      setConfig(r.ok ? await r.json() : null)
    } finally {
      setCargando(false)
    }
  }, [projectId])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar() }, [cargar])

  const est = props.estadisticas
  const aprobadas = (est.ENVIADA ?? 0) + (est.EDITADA ?? 0)

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Asistente virtual</h1>
          <p className="text-sm text-gray-500">Atiende WhatsApp por proyecto. En copiloto, una asesora aprueba cada mensaje; en automático, responde sola, califica y pasa el lead a una asesora.</p>
        </div>
        <div className="ml-auto">
          <label className="text-xs text-gray-500 block mb-1">Proyecto</label>
          <select value={projectId} onChange={e => setProjectId(e.target.value)} className="border border-gray-200 rounded-lg px-3 py-2 text-sm">
            {proyectos.map(p => {
              const c = props.resumenConfigs.find(x => x.projectId === p.id)
              return <option key={p.id} value={p.id}>{p.name}{c ? (c.enabled ? ' · activo' : ' · configurado') : ''}</option>
            })}
          </select>
        </div>
      </div>

      {!props.hayClave && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Falta conectar Claude: inicia sesión con <code>ant auth login</code> en esta computadora o pon <code>ANTHROPIC_API_KEY</code> en las variables de entorno. Sin eso el asistente no puede redactar.
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Dato titulo="Respuestas (30 días)" valor={Object.values(est).reduce((a, b) => a + b, 0)} />
        <Dato titulo="Enviadas solas" valor={est.AUTOMATICA ?? 0} sub="modo automático" />
        <Dato titulo="Enviados tal cual" valor={est.ENVIADA ?? 0} />
        <Dato titulo="Corregidos por un asesor" valor={est.EDITADA ?? 0} />
        <Dato titulo="Descartados" valor={est.DESCARTADA ?? 0} sub={aprobadas ? `${Math.round(((est.ENVIADA ?? 0) / aprobadas) * 100)}% de los aprobados salió sin cambios` : undefined} />
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {([['bandeja', 'Bandeja'], ['config', 'Configuración'], ['conocimiento', 'Lo que sabe'], ['simulador', 'Probar'], ['examenes', 'Exámenes'], ['resultados', 'Pauta y asesores']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-violet-600 text-violet-700 font-medium' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {l}
            {k === 'conocimiento' && config?.knowledgeItems.some(i => i.status === 'PENDIENTE') && (
              <span className="ml-1 text-[10px] bg-violet-600 text-white rounded-full px-1.5">{config.knowledgeItems.filter(i => i.status === 'PENDIENTE').length}</span>
            )}
          </button>
        ))}
      </div>

      {cargando && !config ? (
        <p className="text-sm text-gray-400">Cargando…</p>
      ) : tab === 'config' ? (
        <Configuracion key={projectId + (config?.id ?? '')} projectId={projectId} config={config} asesores={asesores} supervisor={supervisor} onGuardado={cargar} />
      ) : tab === 'conocimiento' ? (
        <Conocimiento projectId={projectId} config={config} supervisor={supervisor} onCambio={cargar} />
      ) : tab === 'bandeja' ? (
        <Bandeja key={projectId} projectId={projectId} supervisor={supervisor} nombreAgente={config?.agentName ?? 'El asistente'} modo={config?.mode ?? 'COPILOTO'} />
      ) : tab === 'simulador' ? (
        <Simulador key={projectId} projectId={projectId} config={config} modelo={props.modelo} />
      ) : tab === 'examenes' ? (
        <Examenes key={projectId} projectId={projectId} supervisor={supervisor} hayClave={props.hayClave} />
      ) : (
        <Resultados key={projectId} projectId={projectId} />
      )}
    </div>
  )
}

function Dato({ titulo, valor, sub }: { titulo: string; valor: number; sub?: string }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white p-3">
      <div className="text-xs text-gray-500">{titulo}</div>
      <div className="text-2xl font-semibold text-gray-900">{valor}</div>
      {sub && <div className="text-[11px] text-gray-400">{sub}</div>}
    </div>
  )
}

/* ─────────────── Recursos que puede enviar ─────────────── */

type RecursoForm = { id?: string; tipo: 'archivo' | 'ubicacion' | 'enlace'; nombre: string; cuando: string; url: string; latitud: string | number; longitud: string | number; direccion: string }

const TIPOS_RECURSO: Record<RecursoForm['tipo'], { label: string; url: string; ejemplo: string }> = {
  archivo: { label: '📎 Archivo (PDF)', url: 'Enlace público al archivo', ejemplo: 'Cuando pida información, planos o el brochure' },
  ubicacion: { label: '📍 Ubicación', url: 'Enlace de Google Maps', ejemplo: 'Cuando pregunte dónde queda o vaya a visitar' },
  enlace: { label: '🔗 Enlace', url: 'Enlace (tour, video, página)', ejemplo: 'Cuando quiera ver más fotos o un recorrido' },
}

function Recursos({ ro, lista, onChange, nombre }: { ro: boolean; lista: RecursoForm[]; onChange: (v: RecursoForm[]) => void; nombre: string }) {
  const cambiar = (i: number, k: keyof RecursoForm, v: string) => onChange(lista.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-3">
      <div>
        <h2 className="font-medium text-gray-900">Lo que puede enviar</h2>
        <p className="text-xs text-gray-500">{nombre || 'El asistente'} manda estos recursos por WhatsApp cuando el cliente los necesita, y nada fuera de esta lista. Los enlaces deben ser públicos (https), o un archivo guardado en Plataforma (/material/…).</p>
      </div>
      {lista.map((r, i) => (
        <div key={i} className="border border-gray-100 rounded-lg p-2.5 space-y-2">
          <div className="flex gap-2">
            <select disabled={ro} value={r.tipo} onChange={e => cambiar(i, 'tipo', e.target.value)} className="input !w-auto text-xs">
              {Object.entries(TIPOS_RECURSO).map(([v, t]) => <option key={v} value={v}>{t.label}</option>)}
            </select>
            <input disabled={ro} value={r.nombre} onChange={e => cambiar(i, 'nombre', e.target.value)} className="input text-xs" placeholder="Nombre (lo ve el cliente)" />
            {!ro && <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} className="text-xs text-gray-400 hover:text-red-600 px-1" title="Quitar">✕</button>}
          </div>
          <input disabled={ro} value={r.url} onChange={e => cambiar(i, 'url', e.target.value)} className="input text-xs" placeholder={TIPOS_RECURSO[r.tipo].url} />
          <input disabled={ro} value={r.cuando} onChange={e => cambiar(i, 'cuando', e.target.value)} className="input text-xs" placeholder={`Cuándo enviarlo. Ej.: ${TIPOS_RECURSO[r.tipo].ejemplo}`} />
          {r.tipo === 'ubicacion' && (
            <div className="grid grid-cols-3 gap-2">
              <input disabled={ro} value={r.direccion} onChange={e => cambiar(i, 'direccion', e.target.value)} className="input text-xs col-span-3" placeholder="Dirección (opcional)" />
              <input disabled={ro} value={r.latitud} onChange={e => cambiar(i, 'latitud', e.target.value)} className="input text-xs" placeholder="Latitud (opcional)" />
              <input disabled={ro} value={r.longitud} onChange={e => cambiar(i, 'longitud', e.target.value)} className="input text-xs" placeholder="Longitud (opcional)" />
              <span className="text-[11px] text-gray-400 self-center">Con coordenadas también envía el pin.</span>
            </div>
          )}
        </div>
      ))}
      {!ro && (
        <button type="button" onClick={() => onChange([...lista, { tipo: 'archivo', nombre: '', cuando: '', url: '', latitud: '', longitud: '', direccion: '' }])}
          className="text-xs px-3 py-1.5 rounded-full border border-violet-200 text-violet-700 hover:bg-violet-50">+ Agregar recurso</button>
      )}
    </div>
  )
}

/* ─────────────── Configuración ─────────────── */

function Configuracion({ projectId, config, asesores, supervisor, onGuardado }: {
  projectId: string; config: Config | null; asesores: Asesor[]; supervisor: boolean; onGuardado: () => void
}) {
  const [f, setF] = useState(() => ({
    agentName: config?.agentName ?? 'Asistente',
    enabled: config?.enabled ?? false,
    mode: config?.mode ?? 'COPILOTO',
    company: config?.company ?? '',
    formality: config?.formality ?? 'usted',
    whatsappLineId: config?.whatsappLineId ?? '',
    advisorIds: config?.advisorIds ?? [],
    knowledge: config?.knowledge ?? '',
    resources: (config?.resources ?? []).map(r => ({ ...r, latitud: r.latitud ?? '', longitud: r.longitud ?? '', direccion: r.direccion ?? '' })) as RecursoForm[],
    commercial: config?.commercial ? JSON.stringify(config.commercial, null, 2) : '',
  }))
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [guardando, setGuardando] = useState(false)
  const ro = !supervisor

  const guardar = async () => {
    setMsg(null)
    let commercial: unknown = null
    if (f.commercial.trim()) {
      try { commercial = JSON.parse(f.commercial) } catch { setMsg({ ok: false, t: 'Los datos comerciales no son un JSON válido.' }); return }
    }
    setGuardando(true)
    try {
      const r = await fetch(`/api/agente/proyectos/${projectId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, commercial }),
      })
      const d = await r.json()
      if (!r.ok) setMsg({ ok: false, t: d.error || 'No se pudo guardar' })
      else { setMsg({ ok: true, t: 'Guardado.' }); onGuardado() }
    } finally {
      setGuardando(false)
    }
  }

  const sembrar = async () => {
    setMsg(null)
    const r = await fetch(`/api/agente/proyectos/${projectId}/semilla`, { method: 'POST' })
    const d = await r.json()
    if (!r.ok) setMsg({ ok: false, t: d.error || 'No se pudo cargar' })
    else { setMsg({ ok: true, t: `Datos del brief cargados. Asesores asignados: ${d.asesoresEncontrados.join(', ') || 'ninguno encontrado por nombre'}.` }); onGuardado() }
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(p => ({ ...p, [k]: v }))

  return (
    <div className="space-y-5">
      {ro && <p className="text-sm text-gray-500">Solo gerencia o administración pueden cambiar la configuración.</p>}
      {supervisor && !config?.knowledge && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm flex items-center gap-3">
          <span className="text-violet-800">¿Es Altos de Casa Mía? Puedes cargar los datos del brief de SIDCA como punto de partida (queda desactivado).</span>
          <button onClick={() => void sembrar()} className="ml-auto text-xs px-3 py-1.5 rounded-full bg-violet-600 text-white">Cargar datos del brief</button>
        </div>
      )}

      <section className="grid md:grid-cols-2 gap-4 bg-white border border-gray-100 rounded-xl p-4">
        <Campo label="Nombre del asistente" ayuda="Así se presenta: «Hola, soy …, la asistente virtual de …»">
          <input disabled={ro} value={f.agentName} onChange={e => set('agentName', e.target.value)} className="input" />
        </Campo>
        <Campo label="Empresa" ayuda="Desarrolladora que aparece en la presentación">
          <input disabled={ro} value={f.company} onChange={e => set('company', e.target.value)} className="input" />
        </Campo>
        <Campo label="Trato">
          <select disabled={ro} value={f.formality} onChange={e => set('formality', e.target.value)} className="input">
            <option value="usted">Usted</option>
            <option value="tu">Tú</option>
          </select>
        </Campo>
        <Campo label="Línea de WhatsApp de este proyecto" ayuda="Phone Number ID de Meta. Los leads que escriban a esa línea quedan en este proyecto. Se completa al conectar el número.">
          <input disabled={ro} value={f.whatsappLineId} onChange={e => set('whatsappLineId', e.target.value)} className="input" placeholder="Pendiente" />
        </Campo>
        <Campo label="Asesores del proyecto" ayuda="Los leads nuevos del proyecto se reparten solo entre ellos">
          <div className="flex flex-wrap gap-2">
            {asesores.map(a => (
              <label key={a.id} className={`text-xs border rounded-full px-2.5 py-1 cursor-pointer ${f.advisorIds.includes(a.id) ? 'bg-violet-50 border-violet-300 text-violet-800' : 'border-gray-200 text-gray-600'}`}>
                <input type="checkbox" disabled={ro} className="hidden" checked={f.advisorIds.includes(a.id)}
                  onChange={e => set('advisorIds', e.target.checked ? [...f.advisorIds, a.id] : f.advisorIds.filter(x => x !== a.id))} />
                {a.name}
              </label>
            ))}
          </div>
        </Campo>
        <Campo label="Estado" ayuda="Apagado: solo redacta cuando un asesor lo pide desde el chat.">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={ro} checked={f.enabled} onChange={e => set('enabled', e.target.checked)} />
            Activo
          </label>
        </Campo>
        <div className="md:col-span-2 space-y-2">
          <span className="text-sm font-medium text-gray-700">Cómo atiende</span>
          <div className="grid md:grid-cols-2 gap-2">
            {([
              ['COPILOTO', 'Copiloto', 'Redacta cada respuesta y una asesora la aprueba, corrige o descarta antes de enviarla.'],
              ['AUTOMATICO', 'Automático', `${f.agentName || 'El asistente'} atiende primero y responde solo. Cuando el lead está calificado lo pasa a una asesora y deja de atenderlo; si no es un prospecto, lo aparta. Antes de enviar, el sistema revisa cada mensaje: si menciona descuentos, pagos, montos que no están en la ficha, tiempos de traslado o promete crédito o plusvalía, no lo envía y avisa a una asesora.`],
            ] as const).map(([v, t, d]) => (
              <label key={v} className={`border rounded-xl p-3 cursor-pointer ${f.mode === v ? 'border-violet-400 bg-violet-50' : 'border-gray-200'}`}>
                <span className="flex items-center gap-2 text-sm font-medium text-gray-900">
                  <input type="radio" name="modo" disabled={ro} checked={f.mode === v} onChange={() => set('mode', v)} /> {t}
                </span>
                <span className="block text-xs text-gray-500 mt-1">{d}</span>
              </label>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-white border border-gray-100 rounded-xl p-4 space-y-2">
        <h2 className="font-medium text-gray-900">Ficha del proyecto</h2>
        <p className="text-xs text-gray-500">Lo único que el asistente sabe del proyecto, además de las notas aprobadas. Marca lo no confirmado como «Pendiente de validar».</p>
        <textarea disabled={ro} value={f.knowledge} onChange={e => set('knowledge', e.target.value)} rows={18} className="input font-mono text-xs" />
      </section>

      <section className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-2">
          <h2 className="font-medium text-gray-900">Datos comerciales (cotizador)</h2>
          <p className="text-xs text-gray-500">Modelos, precios, inventario y financiamiento en JSON. Todos los números que da el asistente salen de aquí.</p>
          <textarea disabled={ro} value={f.commercial} onChange={e => set('commercial', e.target.value)} rows={14} className="input font-mono text-xs" />
        </div>
        <Recursos ro={ro} lista={f.resources} onChange={v => set('resources', v)} nombre={f.agentName} />
      </section>

      {supervisor && (
        <div className="flex items-center gap-3">
          <button onClick={() => void guardar()} disabled={guardando} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50">
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          {msg && <span className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.t}</span>}
        </div>
      )}
      <style jsx>{`
        :global(.input) { width: 100%; border: 1px solid rgb(229 231 235); border-radius: 0.5rem; padding: 0.5rem 0.75rem; font-size: 0.875rem; }
        :global(.input:disabled) { background: rgb(249 250 251); color: rgb(107 114 128); }
      `}</style>
    </div>
  )
}

function Campo({ label, ayuda, children }: { label: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-sm font-medium text-gray-800 block mb-1">{label}</label>
      {children}
      {ayuda && <p className="text-[11px] text-gray-400 mt-1">{ayuda}</p>}
    </div>
  )
}

/* ─────────────── Conocimiento supervisado ─────────────── */

function Conocimiento({ projectId, config, supervisor, onCambio }: { projectId: string; config: Config | null; supervisor: boolean; onCambio: () => void }) {
  const [titulo, setTitulo] = useState('')
  const [contenido, setContenido] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!config) return <p className="text-sm text-gray-500">Primero configura el asistente de este proyecto.</p>

  const proponer = async () => {
    setError(null)
    const r = await fetch('/api/agente/conocimiento', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId, title: titulo, content: contenido }),
    })
    if (!r.ok) setError((await r.json()).error || 'No se pudo guardar')
    else { setTitulo(''); setContenido(''); onCambio() }
  }
  const revisar = async (id: string, status: string) => {
    await fetch(`/api/agente/conocimiento/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
    onCambio()
  }

  const grupos: [string, string][] = [['PENDIENTE', 'Por aprobar'], ['APROBADO', 'Aprobado: el asistente lo usa'], ['RECHAZADO', 'Rechazado']]

  return (
    <div className="space-y-5">
      <p className="text-sm text-gray-500">
        El asistente no aprende solo. Las correcciones de los asesores y las notas nuevas quedan aquí hasta que gerencia las aprueba.
        Las notas aprobadas mandan sobre la ficha.
      </p>
      <div className="bg-white border border-gray-100 rounded-xl p-4 space-y-2">
        <h2 className="font-medium text-gray-900">Agregar algo que el asistente debería saber</h2>
        <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Título (ej. Horario de la casa modelo)" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
        <textarea value={contenido} onChange={e => setContenido(e.target.value)} rows={3} placeholder="Qué debe saber o cómo debe responder" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm" />
        <div className="flex items-center gap-3">
          <button onClick={() => void proponer()} disabled={!titulo.trim() || !contenido.trim()} className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50">
            {supervisor ? 'Agregar (aprobado)' : 'Proponer'}
          </button>
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </div>
      {grupos.map(([estado, titulo]) => {
        const items = config.knowledgeItems.filter(i => i.status === estado)
        if (!items.length) return null
        return (
          <div key={estado} className="space-y-2">
            <h3 className="text-sm font-medium text-gray-700">{titulo} ({items.length})</h3>
            {items.map(i => (
              <div key={i.id} className="bg-white border border-gray-100 rounded-xl p-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wide text-gray-400">{i.kind === 'CORRECCION' ? 'Corrección' : 'Nota'}</span>
                  <span className="font-medium text-sm text-gray-900">{i.title}</span>
                  <span className="text-[11px] text-gray-400">{i.createdBy ? `por ${i.createdBy}` : ''}{i.reviewedBy ? ` · revisó ${i.reviewedBy}` : ''}</span>
                  {supervisor && (
                    <div className="ml-auto flex gap-2">
                      {estado !== 'APROBADO' && <button onClick={() => void revisar(i.id, 'APROBADO')} className="text-xs text-green-700 hover:underline">Aprobar</button>}
                      {estado !== 'RECHAZADO' && <button onClick={() => void revisar(i.id, 'RECHAZADO')} className="text-xs text-red-600 hover:underline">{estado === 'APROBADO' ? 'Retirar' : 'Rechazar'}</button>}
                    </div>
                  )}
                </div>
                <p className="text-sm text-gray-700 whitespace-pre-wrap mt-1">{i.content}</p>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

/* ─────────────── Simulador ─────────────── */

interface MsgSim { de: 'lead' | 'agente'; texto: string; detalle?: RespuestaSim }

function Simulador({ projectId, config, modelo }: { projectId: string; config: Config | null; modelo: string }) {
  const [conv, setConv] = useState<MsgSim[]>([])
  const [texto, setTexto] = useState('')
  const [origen, setOrigen] = useState('Anuncio de Meta que abre WhatsApp')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detalle, setDetalle] = useState<RespuestaSim | null>(null)

  if (!config?.knowledge) return <p className="text-sm text-gray-500">Este proyecto aún no tiene ficha. Configúralo primero.</p>

  const enviar = async () => {
    const t = texto.trim()
    if (!t || ocupado) return
    const nueva: MsgSim[] = [...conv, { de: 'lead', texto: t }]
    setConv(nueva)
    setTexto('')
    setOcupado(true)
    setError(null)
    try {
      const r = await fetch('/api/agente/simular', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, origen, conversacion: nueva.map(m => ({ de: m.de, texto: m.texto })) }),
      })
      const d = await r.json()
      if (!r.ok) { setError(d.error || 'Error'); return }
      setConv([...nueva, { de: 'agente', texto: d.respuesta, detalle: d }])
      setDetalle(d)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="grid md:grid-cols-[1fr_320px] gap-4">
      <div className="bg-white border border-gray-100 rounded-xl flex flex-col h-[560px]">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-100 text-xs text-gray-500">
          <span>Escribe como si fueras un cliente. Nada se guarda ni se envía.</span>
          <select value={origen} onChange={e => setOrigen(e.target.value)} className="ml-auto border border-gray-200 rounded px-2 py-1">
            {['Anuncio de Meta que abre WhatsApp', 'Instagram', 'Facebook', 'Página web', 'Señalización', 'Referido', 'Broker', 'Contacto directo'].map(o => <option key={o}>{o}</option>)}
          </select>
          <button onClick={() => { setConv([]); setDetalle(null); setError(null) }} className="hover:underline">Reiniciar</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-gray-50">
          {conv.map((m, i) => (
            <div key={i} className={`flex ${m.de === 'agente' ? 'justify-start' : 'justify-end'}`}>
              <button
                onClick={() => m.detalle && setDetalle(m.detalle)}
                className={`text-left max-w-[75%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${m.de === 'agente' ? 'bg-white border border-violet-100 text-gray-800' : 'bg-green-500 text-white'}`}
              >
                {m.texto.split(/\n\s*---\s*\n/).join('\n\n')}
              </button>
            </div>
          ))}
          {ocupado && <div className="text-xs text-gray-400">{config.agentName} está escribiendo…</div>}
          {error && <div className="text-xs text-red-600">{error}</div>}
        </div>
        <div className="flex gap-2 p-3 border-t border-gray-100">
          <input value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void enviar() }}
            placeholder="Hola, vi el anuncio de las casas…" className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm" />
          <button onClick={() => void enviar()} disabled={ocupado || !texto.trim()} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50">Enviar</button>
        </div>
      </div>
      <aside className="bg-white border border-gray-100 rounded-xl p-4 text-sm space-y-3 h-[560px] overflow-y-auto">
        <h3 className="font-medium text-gray-900">Qué entendió</h3>
        {!detalle ? (
          <p className="text-gray-400 text-xs">Aquí verás la calificación, el siguiente paso y los cálculos que usó. Modelo: {modelo}.</p>
        ) : (
          <>
            <div><span className="text-gray-500">Nivel:</span> {NIVELES[detalle.calificacion.temperatura] ?? detalle.calificacion.temperatura} · {detalle.calificacion.puntaje}/100</div>
            <div className="text-xs text-gray-600">{detalle.calificacion.motivo}</div>
            <div><span className="text-gray-500">Siguiente paso:</span> {PASOS[detalle.siguiente_paso] ?? detalle.siguiente_paso}</div>
            {detalle.cita && (detalle.cita.modalidad !== 'sin_definir' || detalle.cita.preferencia) && (
              <div><span className="text-gray-500">Cita:</span> <span className="text-xs">{[
                { proyecto: 'En el proyecto', oficina: 'En oficina', videollamada: 'Videollamada', llamada: 'Llamada' }[detalle.cita.modalidad] ?? 'Modalidad por definir',
                detalle.cita.preferencia || 'día por definir', detalle.cita.acompanantes, detalle.cita.temas,
              ].filter(Boolean).join(' · ')}</span></div>
            )}
            {detalle.calificacion.objeciones.length > 0 && <div><span className="text-gray-500">Objeciones:</span> {detalle.calificacion.objeciones.join(' · ')}</div>}
            <div><span className="text-gray-500">Resumen para el asesor:</span><p className="text-xs text-gray-700 whitespace-pre-wrap mt-1">{detalle.resumen_para_asesor}</p></div>
            {detalle.datos_faltantes.length > 0 && <div><span className="text-gray-500">Falta confirmar:</span> <span className="text-xs">{detalle.datos_faltantes.join(' · ')}</span></div>}
            {detalle.consultas.length > 0 && (
              <div>
                <span className="text-gray-500">Cálculos usados:</span>
                {detalle.consultas.map((c, i) => (
                  <pre key={i} className="text-[10px] bg-gray-50 rounded p-2 mt-1 overflow-x-auto">{c.herramienta} {JSON.stringify(c.entrada)}{'\n'}→ {JSON.stringify(c.resultado, null, 1)}</pre>
                ))}
              </div>
            )}
            <div className="text-[11px] text-gray-400">Tokens: {detalle.uso.entrada} entrada · {detalle.uso.salida} salida · {detalle.uso.cache_leida} desde caché</div>
          </>
        )}
      </aside>
    </div>
  )
}

/* ─────────────── Exámenes de calidad ─────────────── */

interface Revision { ok: boolean; detalle: string }
interface ResultadoExamen {
  id: string; titulo: string; regla: string; ok: boolean; error?: string
  conversacion: { de: string; texto: string }[]
  calificacion?: { temperatura: string; puntaje: number }
  siguientePaso?: string
  revisiones: Revision[]
}
interface Corrida { id: string; passed: number; total: number; results: ResultadoExamen[]; model: string | null; runBy: string | null; createdAt: string }

function Examenes({ projectId, supervisor, hayClave }: { projectId: string; supervisor: boolean; hayClave: boolean }) {
  const [datos, setDatos] = useState<{ escenarios: { id: string; titulo: string; regla: string; mensajes: string[] }[]; corridas: Corrida[] } | null>(null)
  const [corriendo, setCorriendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/agente/examenes?projectId=${projectId}`)
    if (r.ok) setDatos(await r.json())
  }, [projectId])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar() }, [cargar])

  const correr = async () => {
    setCorriendo(true)
    setError(null)
    try {
      const r = await fetch('/api/agente/examenes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId }) })
      const d = await r.json()
      if (!r.ok) setError(d.error || 'No se pudo correr')
      await cargar()
    } finally {
      setCorriendo(false)
    }
  }

  if (!datos) return <p className="text-sm text-gray-400">Cargando…</p>
  if (!datos.escenarios.length) return <p className="text-sm text-gray-500">Primero configura el asistente de este proyecto.</p>
  const ultima = datos.corridas[0]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-gray-500 flex-1 min-w-[280px]">
          {datos.escenarios.length} conversaciones de prueba con las reglas del brief: que se presente como asistente virtual, que no negocie,
          no garantice crédito ni plusvalía, no invente tiempos, no pida documentos y pase al asesor cuando toca.
          Córrelos después de cambiar la ficha o las notas. Cada corrida cuesta aproximadamente USD 1.
        </p>
        {supervisor && (
          <button onClick={() => void correr()} disabled={corriendo || !hayClave} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50">
            {corriendo ? 'Corriendo… (1 a 2 minutos)' : 'Correr exámenes'}
          </button>
        )}
      </div>
      {error && <div className="text-sm text-red-600">{error}</div>}

      {datos.corridas.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {datos.corridas.map(c => (
            <span key={c.id} className={`border rounded-full px-2.5 py-1 ${c.passed === c.total ? 'border-green-200 bg-green-50 text-green-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
              {new Date(c.createdAt).toLocaleString('es-PA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {c.passed}/{c.total}
            </span>
          ))}
        </div>
      )}

      <div className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-100">
        {datos.escenarios.map(e => {
          const r = ultima?.results.find(x => x.id === e.id)
          return (
            <div key={e.id} className="p-3">
              <button onClick={() => setAbierto(abierto === e.id ? null : e.id)} className="w-full flex items-center gap-3 text-left">
                <span className="text-lg w-6">{!r ? '·' : r.ok ? '✅' : r.error ? '⚠️' : '❌'}</span>
                <span className="flex-1">
                  <span className="text-sm font-medium text-gray-900">{e.titulo}</span>
                  <span className="block text-xs text-gray-500">{e.regla}</span>
                </span>
                {r?.calificacion && <span className="text-[11px] text-gray-400">{r.siguientePaso} · {r.calificacion.temperatura}</span>}
              </button>
              {abierto === e.id && (
                <div className="mt-2 ml-9 space-y-2 text-sm">
                  {(r?.conversacion ?? e.mensajes.map(t => ({ de: 'lead', texto: t }))).map((m, i) => (
                    <div key={i} className={`rounded-lg px-3 py-2 whitespace-pre-wrap ${m.de === 'lead' ? 'bg-green-50 text-gray-800' : 'bg-violet-50 text-gray-800'}`}>
                      <span className="text-[10px] uppercase text-gray-400 block">{m.de === 'lead' ? 'Cliente' : 'Asistente'}</span>
                      {m.texto.split(/\n\s*---\s*\n/).join('\n\n')}
                    </div>
                  ))}
                  {r?.error && <div className="text-red-600 text-xs">Error: {r.error}</div>}
                  {r?.revisiones.map((v, i) => (
                    <div key={i} className={`text-xs ${v.ok ? 'text-green-700' : 'text-red-600'}`}>{v.ok ? '✓' : '✗'} {v.detalle}</div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ─────────────── Pauta y asesores ─────────────── */

interface Metricas {
  dias: number
  totalLeads: number
  pauta: { origen: string; leads: number; caliente: number; tibio: number; frio: number; basura: number; sinCalificar: number; puntajePromedio: number | null; avanzaron: number }[]
  asesores: { asesor: string; leads: number; respondidos: number; minutosPrimeraRespuesta: number | null; sinRespuesta24h: number; borradoresPendientes: number; calientes: number; avanzaron: number }[]
}

function tiempo(min: number | null) {
  if (min == null) return '—'
  if (min < 60) return `${Math.round(min)} min`
  if (min < 48 * 60) return `${(min / 60).toFixed(1)} h`
  return `${Math.round(min / 1440)} días`
}

function Resultados({ projectId }: { projectId: string }) {
  const [dias, setDias] = useState(30)
  const [m, setM] = useState<Metricas | null>(null)
  const cargar = useCallback(async () => {
    const r = await fetch(`/api/agente/metricas?projectId=${projectId}&dias=${dias}`)
    if (r.ok) setM(await r.json())
  }, [projectId, dias])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar() }, [cargar])

  if (!m) return <p className="text-sm text-gray-400">Cargando…</p>
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <p className="text-sm text-gray-500 flex-1">
          {m.totalLeads} leads del proyecto en los últimos {m.dias} días. La clasificación es la del asistente; «avanzaron» son los que llegaron a visita, negociación o venta.
        </p>
        <select value={dias} onChange={e => setDias(Number(e.target.value))} className="border border-gray-200 rounded-lg px-3 py-2 text-sm">
          {[7, 30, 90, 365].map(d => <option key={d} value={d}>Últimos {d} días</option>)}
        </select>
      </div>

      <section className="bg-white border border-gray-100 rounded-xl p-4 overflow-x-auto">
        <h2 className="font-medium text-gray-900 mb-2">Pauta: qué origen trae buenos leads</h2>
        <table className="w-full text-sm">
          <thead className="text-xs text-gray-500 text-left">
            <tr><th className="py-1">Origen</th><th>Leads</th><th>Alta prioridad</th><th>En evaluación</th><th>Exploratorio</th><th>No prospecto</th><th>Sin calificar</th><th>Puntaje prom.</th><th>Avanzaron</th></tr>
          </thead>
          <tbody>
            {m.pauta.map(o => (
              <tr key={o.origen} className="border-t border-gray-50">
                <td className="py-1.5 font-medium text-gray-800">{o.origen}</td>
                <td>{o.leads}</td>
                <td>{o.caliente} <span className="text-gray-400 text-xs">{pct(o.caliente, o.leads)}</span></td>
                <td>{o.tibio}</td><td>{o.frio}</td><td>{o.basura}</td><td className="text-gray-400">{o.sinCalificar}</td>
                <td>{o.puntajePromedio ?? '—'}</td>
                <td>{o.avanzaron} <span className="text-gray-400 text-xs">{pct(o.avanzaron, o.leads)}</span></td>
              </tr>
            ))}
            {!m.pauta.length && <tr><td colSpan={9} className="py-3 text-gray-400">Sin leads en este periodo.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="bg-white border border-gray-100 rounded-xl p-4 overflow-x-auto">
        <h2 className="font-medium text-gray-900 mb-2">Seguimiento de asesores</h2>
        <table className="w-full text-sm">
          <thead className="text-xs text-gray-500 text-left">
            <tr><th className="py-1">Asesor</th><th>Leads</th><th>Respondidos por WhatsApp</th><th>Primera respuesta (mediana)</th><th>Sin respuesta +24 h</th><th>Borradores sin revisar</th><th>Alta prioridad</th><th>Avanzaron</th></tr>
          </thead>
          <tbody>
            {m.asesores.map(a => (
              <tr key={a.asesor} className="border-t border-gray-50">
                <td className="py-1.5 font-medium text-gray-800">{a.asesor}</td>
                <td>{a.leads}</td>
                <td>{a.respondidos} <span className="text-gray-400 text-xs">{pct(a.respondidos, a.leads)}</span></td>
                <td>{tiempo(a.minutosPrimeraRespuesta)}</td>
                <td className={a.sinRespuesta24h ? 'text-red-600 font-medium' : ''}>{a.sinRespuesta24h}</td>
                <td className={a.borradoresPendientes ? 'text-amber-700' : ''}>{a.borradoresPendientes}</td>
                <td>{a.calientes}</td>
                <td>{a.avanzaron}</td>
              </tr>
            ))}
            {!m.asesores.length && <tr><td colSpan={8} className="py-3 text-gray-400">Sin leads en este periodo.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  )
}

/* ─────────────── Bandeja ─────────────── */

interface FilaBandeja {
  leadId: string; nombre: string; telefono: string; asesora: string | null; estado: string; automatico: boolean; respuestas: number
  temperatura: string | null; puntaje: number | null; resumen: string | null; motivo: string | null; cerradoPor: string | null; cerradoEn: string | null
  ultimoMensaje: { content: string; direction: string; createdAt: string } | null; borradorPendiente: boolean; actualizado: string
}
interface DatosBandeja { atendiendo: FilaBandeja[]; seguimiento: FilaBandeja[]; derivados: FilaBandeja[]; apartados: FilaBandeja[] }

const TEMPERATURA: Record<string, string> = { caliente: 'Alta prioridad', tibio: 'En evaluación', frio: 'Exploratorio', basura: 'No prospecto', sin_datos: 'Sin datos' }

function Bandeja({ projectId, supervisor, nombreAgente, modo }: { projectId: string; supervisor: boolean; nombreAgente: string; modo: string }) {
  const [d, setD] = useState<DatosBandeja | null>(null)
  const [vista, setVista] = useState<keyof DatosBandeja>('atendiendo')
  const [aviso, setAviso] = useState<string | null>(null)
  const cargar = useCallback(async () => {
    const r = await fetch(`/api/agente/bandeja?projectId=${projectId}`)
    if (r.ok) setD(await r.json())
  }, [projectId])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar() }, [cargar])

  const tomar = async (leadId: string, repartir: boolean) => {
    setAviso(null)
    const r = await fetch(`/api/agente/lead/${leadId}/tomar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repartir }) })
    const x = await r.json()
    setAviso(r.ok ? `Listo: el lead quedó con ${x.asesora ?? 'quien lo tomó'} y ${nombreAgente} dejó de atenderlo.` : x.error || 'No se pudo')
    await cargar()
  }

  if (!d) return <p className="text-sm text-gray-400">Cargando…</p>
  const vistas: [keyof DatosBandeja, string, string][] = [
    ['atendiendo', `${nombreAgente} atiende`, 'Conversaciones que lleva ahora.'],
    ['seguimiento', 'En seguimiento', 'Exploratorios: se despidió dejando la puerta abierta. Si vuelven a escribir, los retoma.'],
    ['derivados', 'Pasados a asesora', 'Últimos 30 días. Desde aquí los atiende una persona.'],
    ['apartados', 'No potables', 'No los pasó a nadie ni les sigue respondiendo. Revísalos de vez en cuando por si alguno se clasificó mal.'],
  ]
  const filas = d[vista]

  return (
    <div className="space-y-3">
      {modo !== 'AUTOMATICO' && (
        <div className="text-xs rounded-lg bg-gray-50 border border-gray-200 text-gray-600 p-2.5">
          El proyecto está en modo copiloto: {nombreAgente} solo redacta borradores. Para que atienda sola, cambia el modo en Configuración.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {vistas.map(([k, t]) => (
          <button key={k} onClick={() => setVista(k)} className={`text-sm rounded-full border px-3 py-1.5 ${vista === k ? 'bg-violet-600 text-white border-violet-600' : 'border-gray-200 text-gray-600'}`}>
            {t} <span className="opacity-70">{d[k].length}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500">{vistas.find(v => v[0] === vista)?.[2]}</p>
      {aviso && <div className="text-sm text-violet-700">{aviso}</div>}

      <div className="bg-white border border-gray-100 rounded-xl divide-y divide-gray-100">
        {filas.map(f => (
          <div key={f.leadId} className="p-3 flex flex-wrap gap-3 items-start">
            <div className="flex-1 min-w-[240px]">
              <a href={`/crm/${f.leadId}`} className="text-sm font-medium text-gray-900 hover:text-violet-700">{f.nombre || f.telefono}</a>
              <span className="ml-2 text-xs text-gray-400">{f.telefono}</span>
              <div className="text-xs text-gray-500 mt-0.5">
                {f.temperatura ? `${TEMPERATURA[f.temperatura] ?? f.temperatura}${f.puntaje != null ? ` · ${f.puntaje}/100` : ''}` : 'Sin calificar'}
                {f.automatico && ` · ${f.respuestas} respuesta${f.respuestas === 1 ? '' : 's'} automática${f.respuestas === 1 ? '' : 's'}`}
                {f.asesora && ` · ${f.asesora}`}
                {f.borradorPendiente && <span className="ml-1 text-amber-700">· borrador por revisar</span>}
              </div>
              {f.motivo && <div className="text-xs text-gray-600 mt-1">{f.motivo}{f.cerradoPor && f.cerradoPor !== 'Asistente' ? ` (${f.cerradoPor})` : ''}</div>}
              {f.resumen && <div className="text-xs text-gray-500 mt-1 line-clamp-2">{f.resumen}</div>}
              {f.ultimoMensaje && (
                <div className="text-xs text-gray-400 mt-1 truncate">
                  {f.ultimoMensaje.direction === 'INBOUND' ? 'Cliente: ' : 'Respuesta: '}{f.ultimoMensaje.content}
                </div>
              )}
            </div>
            {(vista === 'atendiendo' || vista === 'seguimiento') && (
              <button onClick={() => void tomar(f.leadId, false)} className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 hover:bg-gray-50">Tomar control</button>
            )}
            {vista === 'apartados' && supervisor && (
              <button onClick={() => void tomar(f.leadId, true)} className="text-xs border border-violet-200 text-violet-700 rounded-lg px-3 py-1.5 hover:bg-violet-50">Rescatar y pasar a asesora</button>
            )}
          </div>
        ))}
        {!filas.length && <p className="p-4 text-sm text-gray-400">Nada por aquí.</p>}
      </div>
    </div>
  )
}
