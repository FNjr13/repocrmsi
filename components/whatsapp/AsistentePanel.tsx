'use client'

import { useCallback, useEffect, useState } from 'react'

interface EstadoAsistente {
  configurado: boolean
  activo: boolean
  nombreAgente: string | null
  modo: string
  conversacion: {
    status: string
    automatic: boolean
    autoReplies: number
    closedBy: string | null
    closedReason: string | null
    temperature: string | null
    score: number | null
    summary: string | null
    nextStep: string | null
    missingData: string[]
  } | null
  sugerencia: { id: string; borrador: string; createdAt: string; freno: string | null; adjuntos: { id: string; nombre: string }[] } | null
  error: string | null
}

const TEMPERATURAS: Record<string, { label: string; cls: string }> = {
  caliente: { label: 'Alta prioridad', cls: 'bg-red-50 text-red-700 border-red-200' },
  tibio: { label: 'En evaluación', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  frio: { label: 'Exploratorio', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  sin_datos: { label: 'Información insuficiente', cls: 'bg-gray-50 text-gray-600 border-gray-200' },
  basura: { label: 'No es prospecto', cls: 'bg-gray-100 text-gray-500 border-gray-200' },
}

const PASOS: Record<string, string> = {
  pasar_a_asesor: 'Recomienda que lo atienda un asesor',
  agendar_cita: 'Quiere una cita: confirmar día, hora y modalidad',
  agendar_visita: 'Quiere visitar: coordinar día y hora',
  agendar_reunion: 'Quiere una reunión: proponer día y hora',
  nutrir_seguimiento: 'Seguimiento a futuro',
  descartar: 'Sugiere descartar',
  continuar_conversacion: 'Conversación en curso',
}

/**
 * Borrador del asistente virtual dentro del chat de WhatsApp de un lead.
 * El asesor lo envía tal cual, lo corrige o lo descarta: nada sale sin su aprobación.
 */
export default function AsistentePanel({ leadId, refresco, onEnviado }: { leadId: string; refresco: number; onEnviado: () => void }) {
  const [estado, setEstado] = useState<EstadoAsistente | null>(null)
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState<null | 'enviar' | 'descartar' | 'generar' | 'tomar'>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [verResumen, setVerResumen] = useState(false)
  const [quitados, setQuitados] = useState<string[]>([])

  const cargar = useCallback(async () => {
    const r = await fetch(`/api/agente/lead/${leadId}`)
    if (r.ok) setEstado(await r.json())
  }, [leadId])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar() }, [cargar, refresco])

  if (!estado?.configurado) return null

  const nombre = estado.nombreAgente || 'Asistente'
  const conv = estado.conversacion
  const temp = conv?.temperature ? TEMPERATURAS[conv.temperature] : null
  const sug = estado.sugerencia

  const actuar = async (accion: 'enviar' | 'descartar') => {
    if (!sug) return
    setOcupado(accion)
    setAviso(null)
    try {
      const r = await fetch(`/api/agente/sugerencias/${sug.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion, texto: editando ? texto : undefined, adjuntos: sug.adjuntos.map(a => a.id).filter(id => !quitados.includes(id)) }),
      })
      const d = await r.json()
      if (!r.ok) setAviso(d.error || 'No se pudo completar')
      else {
        if (d.noEnviados?.length) setAviso(`El mensaje salió, pero WhatsApp no aceptó: ${d.noEnviados.join(', ')}. Revisa que el enlace sea público.`)
        setEditando(false)
        setQuitados([])
        if (accion === 'enviar') onEnviado()
      }
    } finally {
      setOcupado(null)
      void cargar()
    }
  }

  const tomar = async () => {
    setOcupado('tomar')
    setAviso(null)
    try {
      const r = await fetch(`/api/agente/lead/${leadId}/tomar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const d = await r.json()
      if (!r.ok) setAviso(d.error || 'No se pudo')
    } finally {
      setOcupado(null)
      void cargar()
    }
  }

  const generar = async () => {
    setOcupado('generar')
    setAviso(null)
    try {
      const r = await fetch(`/api/agente/lead/${leadId}/generar`, { method: 'POST' })
      const d = await r.json()
      if (!r.ok) setAviso(d.error || 'No se pudo generar')
    } finally {
      setOcupado(null)
      void cargar()
    }
  }

  return (
    <div className="border-t border-violet-100 bg-violet-50/60 px-3 py-2 text-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-semibold text-violet-700">🤖 {nombre}</span>
        {!estado.activo && <span className="text-[11px] text-gray-500">(desactivado en este proyecto: solo a pedido)</span>}
        {temp && (
          <span className={`text-[11px] border rounded-full px-2 py-0.5 ${temp.cls}`}>
            {temp.label}{conv?.score != null ? ` · ${conv.score}/100` : ''}
          </span>
        )}
        {conv?.nextStep && conv.nextStep !== 'continuar_conversacion' && (
          <span className="text-[11px] text-violet-700">{PASOS[conv.nextStep] ?? conv.nextStep}</span>
        )}
        <div className="ml-auto flex gap-2">
          {conv?.summary && (
            <button onClick={() => setVerResumen(v => !v)} className="text-[11px] text-violet-700 hover:underline">
              {verResumen ? 'Ocultar resumen' : 'Ver resumen'}
            </button>
          )}
          {!sug && (
            <button onClick={() => void generar()} disabled={!!ocupado} className="text-[11px] text-violet-700 hover:underline disabled:opacity-50">
              {ocupado === 'generar' ? 'Redactando…' : 'Pedir borrador'}
            </button>
          )}
        </div>
      </div>

      {conv?.automatic && (conv.status === 'ACTIVA' || conv.status === 'SEGUIMIENTO') && (
        <div className="mt-2 flex items-center gap-2 text-xs bg-white border border-violet-200 rounded-lg px-2 py-1.5">
          <span className="text-violet-800">
            {nombre} está atendiendo este lead y responde sola ({conv.autoReplies} respuesta{conv.autoReplies === 1 ? '' : 's'}).
            {conv.status === 'SEGUIMIENTO' && ' En seguimiento: si vuelve a escribir, lo retoma.'}
          </span>
          <button onClick={() => void tomar()} disabled={!!ocupado} className="ml-auto shrink-0 px-2.5 py-1 rounded-full border border-violet-300 text-violet-700 hover:bg-violet-50 disabled:opacity-50">
            {ocupado === 'tomar' ? 'Tomando…' : 'Tomar control'}
          </button>
        </div>
      )}
      {conv?.status === 'DERIVADA' && conv.closedReason && (
        <div className="mt-1 text-[11px] text-gray-500">
          {conv.closedBy === 'Asistente' ? `${nombre} pasó este lead a una asesora` : `${conv.closedBy} tomó el lead`}: {conv.closedReason}. {nombre} ya no le responde.
        </div>
      )}
      {conv?.status === 'DESCARTADA' && (
        <div className="mt-2 flex items-center gap-2 text-xs bg-gray-50 border border-gray-200 rounded-lg px-2 py-1.5">
          <span className="text-gray-600">{nombre} apartó este lead como no potable{conv.closedReason ? ` (${conv.closedReason.replace(/^No potable: /, '')})` : ''} y no le responde.</span>
          <button onClick={() => void tomar()} disabled={!!ocupado} className="ml-auto shrink-0 px-2.5 py-1 rounded-full border border-gray-300 text-gray-700 hover:bg-white disabled:opacity-50">
            Atenderlo yo
          </button>
        </div>
      )}

      {verResumen && conv?.summary && (
        <div className="mt-2 text-xs text-gray-700 bg-white border border-violet-100 rounded-lg p-2 whitespace-pre-wrap">
          {conv.summary}
          {conv.missingData.length > 0 && (
            <div className="mt-1 text-gray-500">Falta confirmar: {conv.missingData.join(' · ')}</div>
          )}
        </div>
      )}

      {sug && (
        <div className="mt-2 bg-white border border-violet-200 rounded-xl p-2">
          {sug.freno ? (
            <div className="text-[11px] text-amber-700 mb-1">⚠️ {nombre} no lo envió sola: {sug.freno.replace(/^Frenado antes de enviar: /, "")}. Revísalo antes de enviarlo.</div>
          ) : (
            <div className="text-[11px] text-gray-500 mb-1">Borrador para aprobar — no se envía hasta que lo apruebes</div>
          )}
          {editando ? (
            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value)}
              rows={Math.min(8, texto.split('\n').length + 1)}
              className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
            />
          ) : (
            <p className="whitespace-pre-wrap text-gray-800">{sug.borrador}</p>
          )}
          {sug.adjuntos.length > 0 && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-gray-500">También envía:</span>
              {sug.adjuntos.map(a => {
                const fuera = quitados.includes(a.id)
                return (
                  <button key={a.id} type="button" onClick={() => setQuitados(q => (fuera ? q.filter(x => x !== a.id) : [...q, a.id]))}
                    title={fuera ? 'Volver a incluir' : 'Quitar'}
                    className={`px-2 py-0.5 rounded-full border ${fuera ? 'border-gray-200 text-gray-400 line-through' : 'border-violet-200 text-violet-700 bg-violet-50'}`}>
                    📎 {a.nombre}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex gap-2 mt-2 justify-end">
            <button onClick={() => void actuar('descartar')} disabled={!!ocupado} className="text-xs px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50">
              Descartar
            </button>
            {editando ? (
              <button onClick={() => setEditando(false)} disabled={!!ocupado} className="text-xs px-3 py-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50">
                Cancelar edición
              </button>
            ) : (
              <button onClick={() => { setTexto(sug.borrador); setEditando(true) }} disabled={!!ocupado} className="text-xs px-3 py-1 rounded-full border border-violet-200 text-violet-700 hover:bg-violet-50">
                Editar
              </button>
            )}
            <button onClick={() => void actuar('enviar')} disabled={!!ocupado || (editando && !texto.trim())} className="text-xs px-3 py-1 rounded-full bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">
              {ocupado === 'enviar' ? 'Enviando…' : editando ? 'Enviar corregido' : 'Aprobar y enviar'}
            </button>
          </div>
        </div>
      )}

      {(aviso || estado.error) && <div className="mt-1 text-xs text-red-600">{aviso || `No se pudo redactar el último borrador: ${estado.error}`}</div>}
    </div>
  )
}
