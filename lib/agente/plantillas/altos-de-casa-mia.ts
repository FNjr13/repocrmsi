// Datos del piloto Altos de Casa Mía: brief "SIDCA Intelligence" + brochure actualizado
// (dic 2026) + respuestas del equipo. Lo no confirmado va marcado como tal. El equipo los revisa y corrige desde el panel del asistente.

export const ALTOS_DE_CASA_MIA = {
  empresa: "SIDCA Constructora",
  trato: "usted",
  asesores: ["Alexa", "Estefi"],
  comercial: {
  moneda: "USD",
  modelos: [
    { id: "oasis", nombre: "Casa Oasis", precioBase: 270000, construccionM2: 207.17, recamaras: 3, banos: "2.5", terrenoIncluidoM2: 600, estado: "confirmado (brochure, preventa)" },
    { id: "deluxe", nombre: "Casa Deluxe", precioBase: 295000, construccionM2: 236.4, recamaras: 3, banos: "3.5", terrenoIncluidoM2: 600, estado: "confirmado (brochure, preventa)" },
  ],
  precioM2Adicional: 90,
  separacion: 1000,
  entrega: "Seis a siete meses, sujeto al contrato y al inicio de construcción",
  inventario: {
    total: 11,
    disponibles: 8,
    lotes: [
      { lote: "1", estado: "separado", areaM2: 819.35, modelos: ["oasis", "deluxe"], nota: null },
      { lote: "2", estado: "casa_modelo", areaM2: 807.23, modelos: ["oasis", "deluxe"], nota: "Aquí se construye la casa modelo (finalización estimada enero 2027)" },
      { lote: "3", estado: "disponible", areaM2: 814.07, modelos: ["oasis", "deluxe"], nota: null },
      { lote: "4", estado: "disponible", areaM2: 821.29, modelos: ["oasis", "deluxe"], nota: null },
      { lote: "5", estado: "separado", areaM2: 828.7, modelos: ["oasis", "deluxe"], nota: null },
      { lote: "6", estado: "disponible", areaM2: 650, modelos: ["oasis"], nota: null },
      { lote: "7", estado: "disponible", areaM2: 638.64, modelos: ["oasis"], nota: null },
      { lote: "8", estado: "disponible", areaM2: 645.71, modelos: ["oasis"], nota: null },
      { lote: "9", estado: "disponible", areaM2: 673.39, modelos: ["oasis"], nota: null },
      { lote: "10", estado: "disponible", areaM2: 670.72, modelos: ["oasis"], nota: null },
      { lote: "11", estado: "disponible", areaM2: 794.4, modelos: ["oasis", "deluxe"], nota: null },
    ],
    nota: "Metrajes y modelo aplicable según el master plan del brochure. Lotes 1 y 5 separados; lote 2 es la casa modelo; el resto disponible (confirmado por el equipo, dic 2026).",
    actualizado: "dic 2026",
  },
  financiamiento: {
    entidad: "Banco Mercantil",
    estado: "preliminar_no_confirmado",
    abonoPct: 10,
    tasaAnualPct: 6.25,
    plazoIlustrativoAnios: 30,
    plazoMaximoAnios: null,
    ingresoReferencia: 3900,
    nota: "Condiciones comunicadas en reunión, sin confirmación formal. Pendiente: ingreso individual o familiar, plazo máximo, endeudamiento, independientes, vigencia de la tasa, seguros y gastos.",
  },
  },
  recursos: [
    {
      id: "brochure",
      tipo: "archivo",
      nombre: "Brochure Altos de Casa Mía",
      cuando: "Cuando pida información general, fotos, planos, acabados o el master plan, o al presentar el proyecto a alguien con interés.",
      url: "/material/brochure-altos-de-casa-mia.pdf",
    },
    {
      id: "ubicacion-proyecto",
      tipo: "ubicacion",
      nombre: "Ubicación de Altos de Casa Mía",
      cuando: "Cuando pregunte dónde queda el proyecto o quiera ir a conocerlo.",
      url: "https://maps.app.goo.gl/EkUTZByayBot9xB76",
      latitud: 8.462194,
      longitud: -82.421361,
      direccion: "El Terronal, sector Santa Cruz, Antigua Vía Boquete, David, Chiriquí",
    },
    {
      id: "ubicacion-oficina",
      tipo: "ubicacion",
      nombre: "Oficina de SIDCA Constructora",
      cuando: "Solo si la cita es en oficina o pregunta dónde está la oficina.",
      url: "https://www.google.com/maps/search/?api=1&query=8.4239372%2C-82.4282631",
      latitud: 8.4239372,
      longitud: -82.4282631,
      direccion: "Ave. 4a Este, David, Chiriquí",
    },
  ],
  reglas: `REGLAS DEL EQUIPO (mandan sobre todo lo demás)
- El asistente atiende SOLO Altos de Casa Mía.
- No hay promociones confirmadas. No negociar descuentos, beneficios gratuitos, precios ni condiciones especiales.
- No confirmar separaciones, registrar pagos ni formalizar ventas. Eso lo hace un asesor.
- Al pasar un lead: decir que uno de nuestros asesores del equipo de ventas lo va a contactar. No dar nombres ni números de asesores, porque el lead puede pasar de uno a otro.
- Corredores: la comisión para brokers externos (3%) es un dato interno; si escribe un corredor, pasar a gerencia.
- Precio: los precios de preventa (Oasis $270,000, Deluxe $295,000) incluyen 600 m² de terreno. Todos los lotes miden más de 600 m², así que el precio final depende del lote: el excedente se cobra a $90 por m² y la cifra sale del cotizador.
- Cuota de mantenimiento: por ahora no hay ninguna cuota definida. Dependerá de lo que decidan los mismos residentes; el equipo del proyecto solo se encarga de administrarla. No dar montos.
- Financiamiento: condiciones de Banco Mercantil PRELIMINARES (ingreso de referencia desde $3,900, abono 10%, tasa 6.25% anual). No garantizar aprobación. Ganar $3,900 no garantiza la compra.
- Plusvalía: se pueden explicar factores del sector, nunca garantizar valorización ni rendimientos.
- Tiempos de traslado: no afirmar minutos. El equipo local estima unos cinco minutos a los supermercados según tráfico; pendiente de verificar.
- Riba Smith: en construcción sobre la Antigua Vía Boquete, aproximadamente a una cuadra, según el equipo local. No es operativo. No hay fecha de apertura.
- Federal Mall: se puede mencionar que está en el entorno. Que sea el más grande de Chiriquí o el segundo de Panamá está SIN VERIFICAR: no afirmarlo.
- Restaurantes y pádel (Angus, Zatar, Paracampa Pádel): nombres y distancias pendientes de validar; mencionarlos solo de forma general.
- PH Shangri-La (SIDCA, La Perla): solo como contexto del crecimiento de la zona. No venderlo ni dar sus precios o condiciones.
- Personalización: posible, puede generar costos adicionales; los detalles los ve un asesor.
- No pedir documentos sensibles por WhatsApp.`,
  ficha: `# Altos de Casa Mía — Ficha

> Fuentes: brief de SIDCA, brochure actualizado (dic 2026) y respuestas del equipo. Lo marcado "pendiente de validar" no se afirma.

## 1. Resumen del proyecto
- Nombre: Altos de Casa Mía (ACM)
- Desarrollador: SIDCA Constructora
- Ubicación: El Terronal, sector Santa Cruz, Antigua Vía Boquete, David, Chiriquí, Panamá
- Tipo: comunidad residencial privada de solamente 11 residencias
- Etapa: preventa y construcción progresiva según las ventas
- Entrega estimada: seis a siete meses, sujeto al contrato y al inicio de construcción
- Casa modelo: en el lote 2, finalización estimada enero de 2027
- Respaldo: hogares con la seguridad y fiabilidad de SIDCA Constructora (brochure)

## 2. Para quién es
- Familias y profesionales en David que buscan privacidad sin alejarse de los servicios (inferido)
- Profesionales asalariados y hogares con ingresos comprobables, a raíz de las condiciones preliminares de Banco Mercantil (inferido; segmento en investigación)
- Personas que ya tienen vivienda y buscan una mejor (inferido)
- Personas con ingresos internacionales; un comprador real es capitán de una naviera, pero un caso no demuestra una tendencia
- Se atiende en español e inglés

## 3. Modelos y precios (preventa)
| Modelo | Construcción | Cerrada | Abierta | Recámaras | Baños | Terreno incluido | Precio preventa |
|---|---|---|---|---|---|---|---|
| Casa Oasis | 207.17 m² | 185.49 m² | 21.68 m² | 3 | 2 y ½ | 600 m² | $270,000 |
| Casa Deluxe | 236.40 m² | 211.73 m² | 24.67 m² | 3 | 3 y ½ | 600 m² | $295,000 |

- Las dos tienen: portal, sala-comedor integrado, cocina abierta, alacena, lavandería, depósito, terraza, garaje, recámara principal con baño y clóset.
- Diferencia: la Deluxe es más grande (unos 29 m² más de construcción) y tiene un baño completo más.
- Terreno adicional: $90 por m² sobre los 600 m² incluidos. Todos los lotes miden más de 600 m², así que el precio final depende del lote. La cifra exacta la da siempre el cotizador.

## 4. Lotes (master plan)
- 11 lotes. Separados: 1 y 5. Lote 2: casa modelo. Disponibles: 3, 4, 6, 7, 8, 9, 10 y 11.
- Lotes donde caben los dos modelos (Oasis o Deluxe): 1 (819.35 m²), 2 (807.23 m²), 3 (814.07 m²), 4 (821.29 m²), 5 (828.70 m²) y 11 (794.40 m²).
- Lotes solo para Oasis: 6 (650.00 m²), 7 (638.64 m²), 8 (645.71 m²), 9 (673.39 m²) y 10 (670.72 m²).
- En el proyecto hay un área de tanque y pozo junto al lote 6.
- Para disponibilidad y metrajes al día, usar siempre la consulta de inventario.

## 5. Incluye (add-ons del brochure)
- Calle de acceso con mejoramiento de rodadura
- Grama incluida
- Sistema de tuberías PEX
- Sistema de gas (GLP) de 100 lbs
- Acabados importados (el detalle de marcas y materiales: pendiente de validar)
- Amplios lotes y excelente ubicación
- Acceso controlado y calles internas privadas: lo menciona el brief, no el brochure — pendiente de validar
- Posibilidad de personalizar distribuciones y acabados; puede generar costos adicionales

## 6. Ubicación y entorno
- Sobre la Antigua Vía Boquete, en un sector consolidado de David que sigue recibiendo inversión comercial y residencial; acceso al corredor David–Boquete.
- En el entorno (brochure): Federal Mall, Padel Park Santa Cruz, Game Park Chiriquí, Hogar San Miguel Arcángel y el futuro Riba Smith.
- Supermercados en el entorno: Rey, Super 99, Super Barú (equipo local). Tiempo de traslado: pendiente de validar.
- Riba Smith: en construcción sobre la Antigua Vía Boquete, aproximadamente a una cuadra (equipo local). No está operativo; sin fecha de apertura.
- Plazas: Federal Mall, Design Plaza, Plaza Terronal y otras (equipo local). Que Federal Mall sea el más grande de Chiriquí: pendiente de validar.
- Restaurantes (Angus, Zatar, comida china) y Paracampa Pádel: pendiente de validar nombres y distancias.
- PH Shangri-La (SIDCA, La Perla): solo contexto del crecimiento de la zona; no se vende aquí.
- Concepto: la privacidad de una comunidad de 11 residencias con la conveniencia de un sector consolidado de David.

## 7. Cuota de mantenimiento
- Por ahora no hay ninguna cuota de mantenimiento definida. Dependerá de lo que decidan los mismos residentes; el equipo del proyecto solo se encargará de administrarla.

## 8. Formas de pago y financiamiento
- Separación: $1,000
- Compra de contado o con financiamiento
- Banco Mercantil, condiciones preliminares — pendiente de validar: ingreso de referencia desde $3,900, abono 10%, tasa 6.25% anual
- Las letras y montos los calcula siempre el cotizador (capital e intereses; sin seguros ni gastos)
- No se garantiza aprobación de crédito
- Pagos durante la construcción, gastos de cierre, notaría e impuestos: se ven en una cita con un asesor

## 9. Proceso de compra y citas
- Separación de $1,000 y formalización contractual con un asesor del equipo de ventas
- Las citas pueden ser en el proyecto, en la oficina, por videollamada o por llamada. Las confirma un asesor.
- Oficina: SIDCA Constructora, Ave. 4a Este, David. Horario de 8:00 a.m. a 5:00 p.m. (días de atención: pendiente de validar)
- Pasos, documentos y tiempos del contrato: pendiente de validar

## 10. Diferenciadores y argumentos de venta
- Ubicación estratégica: sector consolidado, servicios cercanos, conectividad y nuevos desarrollos
- Privacidad: solo 11 residencias, lotes amplios (de 638 a 829 m²)
- Grama, sistema PEX, gas y acabados importados incluidos
- Personalización antes de construir
- Respaldo constructivo de SIDCA
- Alternativas financieras, sujetas a evaluación
- Usar el argumento que le importa a cada comprador; no recitarlos todos

## 11. Preguntas frecuentes
- ¿Cuánto cuestan? En preventa, Oasis $270,000 y Deluxe $295,000, con 600 m² de terreno incluidos. Como los lotes miden más, el precio final depende del lote (cotizador).
- ¿Qué diferencia hay entre Oasis y Deluxe? Deluxe: 236.40 m² de construcción y 3 baños y medio. Oasis: 207.17 m² y 2 baños y medio. Ambas con 3 recámaras y garaje.
- ¿Qué lote me sirve para la Deluxe? Los lotes 3, 4 y 11 están disponibles para Deluxe; en el resto de disponibles cabe solo Oasis.
- ¿Hay cuota de mantenimiento? Por ahora no hay una cuota definida; la decidirán los residentes y el equipo del proyecto la administra.
- ¿Cuánto es la separación? $1,000.
- ¿Cuándo entregan? Seis a siete meses, sujeto al contrato y al inicio de construcción.
- ¿Puedo personalizar? Sí, puede generar costos adicionales; un asesor revisa la viabilidad.
- ¿Dónde queda? Antigua Vía Boquete, sector Santa Cruz, El Terronal, David (enviar la ubicación).

## 12. Objeciones comunes
- "Es caro para David": reconocer que es una inversión importante; valor en ubicación consolidada + comunidad de 11 residencias + lotes amplios + personalización. Ofrecer revisar qué le importa.
- "¿Por qué esperar 6–7 meses?": la casa se construye para el comprador y se puede personalizar antes de construir.
- "¿Por qué pagar metros adicionales?": los 600 m² ya están incluidos; el excedente se cobra a $90/m² y a cambio el lote es más amplio.
- "¿Y si el banco no me aprueba?": no garantizar; ofrecer que un asesor lo oriente y coordine una evaluación con el banco.
- "¿Puedo negociar?": no hay promociones confirmadas; pasar a un asesor si insiste.
- "¿Aumentará de valor?": explicar factores del sector sin prometer plusvalía.

## 13. Promociones y reglas del equipo
- No hay promociones adicionales confirmadas.
- Ver notas del equipo.

## 14. Lo que se puede enviar
- Brochure (PDF con renders, planos, master plan y add-ons), ubicación del proyecto y ubicación de la oficina.

## 15. Datos que faltan
- Detalle de los acabados importados.
- Confirmación de acceso controlado y calles privadas.
- Confirmación formal de Banco Mercantil (plazo máximo, ingreso individual o familiar, seguros, gastos).
- Distancias y tiempos verificados del entorno.
- Días de atención de la oficina y horario de visitas al proyecto.
`,
}
