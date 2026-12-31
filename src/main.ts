import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './style.css'
import { splitDailyTrend } from './trend'

type Reading = {
  station_id: string
  station: string
  district: string
  date: string
  time: string
  latitude: number
  longitude: number
  pm10_ug_m3: number | null
  pm25_ug_m3: number | null
  no2_ug_m3: number | null
}

type MetricKey = 'pm25_ug_m3' | 'pm10_ug_m3' | 'no2_ug_m3'
type Station = { id: string; name: string; district: string; lat: number; lon: number; count: number; pm25: number | null }

const metrics: Record<MetricKey, { label: string; short: string; color: string }> = {
  pm25_ug_m3: { label: 'Partículas finas', short: 'PM2.5', color: '#4fdbc8' },
  pm10_ug_m3: { label: 'Partículas inhalables', short: 'PM10', color: '#5de6ff' },
  no2_ug_m3: { label: 'Dióxido de nitrógeno', short: 'NO₂', color: '#ad9cff' },
}

const app = document.querySelector<HTMLDivElement>('#app')!
let readings: Reading[] = []
let stations: Station[] = []
let activeStation = 'all'
let activeMetric: MetricKey = 'pm25_ug_m3'
let map: L.Map | undefined

const number = (value: number | null | undefined, digits = 1) => value == null || !Number.isFinite(value)
  ? '—'
  : new Intl.NumberFormat('es-PE', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value)

const titleCase = (value: string) => value.toLowerCase().split(/[_\s]+/).map(word => word ? word[0].toUpperCase() + word.slice(1) : '').join(' ')
const dateLabel = (value: string) => new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: 'short' }).format(new Date(`${value}T12:00:00`)).replace('.', '')

function parseCsv(text: string): Reading[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [header, ...data] = rows
  const index = Object.fromEntries(header.map((key, i) => [key, i]))
  const numeric = (value: string) => value === '' ? null : Number(value)
  return data.filter(columns => columns.length >= header.length).map(columns => ({
    station_id: columns[index.station_id], station: columns[index.station], district: columns[index.district],
    date: columns[index.date], time: columns[index.time], latitude: Number(columns[index.latitude]), longitude: Number(columns[index.longitude]),
    pm10_ug_m3: numeric(columns[index.pm10_ug_m3]), pm25_ug_m3: numeric(columns[index.pm25_ug_m3]), no2_ug_m3: numeric(columns[index.no2_ug_m3]),
  }))
}

function average(values: Array<number | null>) {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value))
  return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null
}

function filtered() { return activeStation === 'all' ? readings : readings.filter(row => row.station_id === activeStation) }

function render() {
  const current = filtered()
  const stats = (Object.keys(metrics) as MetricKey[]).map(key => ({ key, value: average(current.map(row => row[key])), valid: current.filter(row => row[key] !== null).length, missing: current.filter(row => row[key] === null).length }))
  const metric = metrics[activeMetric]
  const daily = new Map<string, number[]>()
  for (const reading of current) {
    const value = reading[activeMetric]
    if (value === null) continue
    const values = daily.get(reading.date) ?? []
    values.push(value); daily.set(reading.date, values)
  }
  const trend = [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, values]) => ({ date, value: average(values)! }))
  const chartW = 760, chartH = 236, pad = { top: 15, right: 10, bottom: 30, left: 36 }
  const max = Math.max(...trend.map(point => point.value), 1) * 1.12
  const segments = splitDailyTrend(trend)
  const chartX = (position: number) => pad.left + position * (chartW - pad.left - pad.right)
  const chartY = (value: number) => pad.top + (chartH - pad.top - pad.bottom) * (1 - value / max)
  const baseline = chartH - pad.bottom
  const chartSeries = segments.map(segment => {
    const coordinates = segment.map(point => `${chartX(point.position)},${chartY(point.value)}`)
    if (segment.length === 1) {
      return `<circle cx="${chartX(segment[0].position)}" cy="${chartY(segment[0].value)}" r="3" fill="${metric.color}"/>`
    }
    const firstX = chartX(segment[0].position)
    const lastX = chartX(segment[segment.length - 1].position)
    const line = coordinates.join(' ')
    return `<polygon points="${firstX},${baseline} ${line} ${lastX},${baseline}" fill="url(#chart-fill)"/><polyline points="${line}" fill="none" stroke="${metric.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
  }).join('')
  const labelPoints = trend.length ? [...new Set([0, Math.floor((trend.length - 1) / 2), trend.length - 1])].map(index => {
    const point = trend[index]
    const position = segments.flat().find(item => item.date === point.date)!.position
    return `<text x="${chartX(position)}" y="${chartH - 6}" class="axis-text" text-anchor="middle">${dateLabel(point.date)}</text>`
  }).join('') : ''
  const stationsSorted = stations.slice().sort((a, b) => (b.pm25 ?? -1) - (a.pm25 ?? -1))
  const latest = readings.reduce((value, row) => row.date > value ? row.date : value, readings[0]?.date ?? '')
  const first = readings.reduce((value, row) => row.date < value ? row.date : value, readings[0]?.date ?? '')

  if (map) { map.remove(); map = undefined }
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" href="#top" aria-label="AireLima, inicio"><span class="brand-mark">a.</span><span>Aire<span>Lima</span></span></a>
        <div class="side-label">ESPACIO DE TRABAJO</div>
        <nav class="side-nav" aria-label="Navegación principal">
          <a class="nav-link selected" href="#resumen"><span class="nav-icon">◫</span>Resumen</a>
          <a class="nav-link" href="#estaciones"><span class="nav-icon">⌖</span>Estaciones</a>
          <a class="nav-link" href="#metodologia"><span class="nav-icon">▤</span>Metodología</a>
        </nav>
        <div class="sidebar-bottom"><div class="side-status"><span class="status-dot"></span><span>Muestra disponible<br><small>Histórica · no en tiempo real</small></span></div><div class="side-credit">UN PROYECTO DE<br><strong>ryamunu</strong></div></div>
      </aside>

      <main id="top" class="main-content">
        <header class="topbar"><div class="breadcrumb">Lima Metropolitana <span>/</span> Calidad del aire</div><div class="topbar-right"><span class="source-pill"><i></i> Datos abiertos SENAMHI</span><span class="avatar">JP</span></div></header>
        <section id="resumen" class="page-heading"><div><div class="eyebrow">PANEL DE MONITOREO <span>·</span> ${dateLabel(first)} — ${dateLabel(latest)} 2024</div><h1>Respira. Observa.<br><em>Entiende el aire.</em></h1><p>Una mirada clara a las mediciones ambientales de Lima Metropolitana.</p></div><div class="heading-note"><span class="note-icon">◷</span><div><strong>Datos históricos</strong><small>Última medición · ${dateLabel(latest)} 2024</small></div></div></section>

        <section class="notice" aria-label="Aviso sobre los datos"><span class="notice-icon">i</span><p><strong>Esta vista usa una muestra histórica, no datos en vivo.</strong> Las mediciones disponibles llegan hasta el 31 de mayo de 2024.</p><span class="notice-tag">90 DÍAS</span></section>

        <section class="controls" aria-label="Filtros de datos"><div class="control-copy"><span class="control-icon">⌁</span><div><strong>Explorar mediciones</strong><small>Filtra el resumen por estación</small></div></div><label for="station-filter">ESTACIÓN</label><select id="station-filter"><option value="all">Todas las estaciones</option>${stations.map(station => `<option value="${station.id}" ${activeStation === station.id ? 'selected' : ''}>${titleCase(station.name)} · ${titleCase(station.district)}</option>`).join('')}</select><button id="reset-filter" class="reset-button" ${activeStation === 'all' ? 'disabled' : ''}>Restablecer</button></section>

        <section class="section-head"><div><span class="eyebrow">RESUMEN DE MEDICIONES</span><h2>Lo esencial, de un vistazo</h2></div><span class="unit-note">Concentración · µg/m³</span></section>
        <section class="metric-grid">${stats.map(({ key, value, valid, missing }) => { const item = metrics[key]; return `<article class="metric-card ${key === activeMetric ? 'metric-active' : ''}" data-metric="${key}" tabindex="0" role="button" aria-label="Ver tendencia de ${item.short}"><div class="metric-top"><span class="metric-symbol ${key}">${key === 'pm25_ug_m3' ? '2.5' : key === 'pm10_ug_m3' ? '10' : 'N'}</span><span class="metric-status"><i></i> Promedio observado</span></div><div class="metric-label">${item.short} <span>${item.label}</span></div><div class="metric-value">${number(value)}<small>µg/m³</small></div><div class="metric-foot"><span>${valid.toLocaleString('es-PE')} valores</span><span>${missing.toLocaleString('es-PE')} sin dato</span></div><div class="metric-spark" style="--spark:${item.color}"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div></article>` }).join('')}</section>

        <section class="content-grid">
          <article class="panel chart-panel"><div class="panel-heading"><div><span class="eyebrow">EVOLUCIÓN DIARIA</span><h2>${metric.short} en el tiempo</h2></div><select id="metric-filter" aria-label="Métrica de la gráfica">${Object.entries(metrics).map(([key, item]) => `<option value="${key}" ${activeMetric === key ? 'selected' : ''}>${item.short}</option>`).join('')}</select></div><div class="chart-subtitle">Promedio de mediciones válidas por día <span>· ${trend.length} días con datos</span></div><div class="chart-wrap">${trend.length ? '' : '<p class="chart-empty" role="status">No hay mediciones válidas para esta selección. Prueba otra estación o métrica.</p>'}<svg style="display:${trend.length ? 'block' : 'none'}" class="trend-chart" viewBox="0 0 ${chartW} ${chartH}" role="img" aria-label="Tendencia diaria de ${metric.short}"><defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${metric.color}" stop-opacity=".27"/><stop offset="100%" stop-color="${metric.color}" stop-opacity="0"/></linearGradient></defs>${[0, .25, .5, .75, 1].map(t => { const y = pad.top + (chartH - pad.top - pad.bottom) * t; return `<line x1="${pad.left}" x2="${chartW - pad.right}" y1="${y}" y2="${y}" class="grid-line"/><text x="${pad.left - 8}" y="${y + 4}" class="axis-text" text-anchor="end">${number(max * (1 - t), 0)}</text>` }).join('')}${chartSeries}${labelPoints}</svg></div><div class="chart-legend"><span><i style="background:${metric.color}"></i>Promedio diario</span><span>Fuente: SENAMHI</span></div></article>
          <article class="panel map-panel"><div class="panel-heading"><div><span class="eyebrow">RED DE MONITOREO</span><h2>Estaciones en Lima</h2></div><span class="map-count">${stations.length} <small>estaciones</small></span></div><div id="map" class="map-frame" aria-label="Mapa de estaciones de monitoreo en Lima"></div><div class="map-legend"><span><i></i> Estación de monitoreo</span><span>OpenStreetMap</span></div></article>
        </section>

        <section id="estaciones" class="stations-section"><div class="section-head"><div><span class="eyebrow">PUNTOS DE MEDICIÓN</span><h2>Estaciones de monitoreo</h2></div><span class="unit-note">Ordenadas por promedio PM2.5</span></div><div class="table-wrap"><table><thead><tr><th>ESTACIÓN</th><th>DISTRITO</th><th>LECTURAS</th><th>PM2.5 PROM.</th><th>ESTADO DE MUESTRA</th></tr></thead><tbody>${stationsSorted.map(station => `<tr data-station="${station.id}" tabindex="0"><td><span class="table-pin">⌖</span><strong>${titleCase(station.name)}</strong></td><td>${titleCase(station.district)}</td><td>${station.count.toLocaleString('es-PE')}</td><td><span class="table-value">${number(station.pm25)} <small>µg/m³</small></span></td><td><span class="sample-state"><i></i> Histórica</span></td></tr>`).join('')}</tbody></table></div></section>

        <section id="metodologia" class="methodology"><div class="method-icon">⌘</div><div><span class="eyebrow">SOBRE ESTA VISTA</span><h2>Datos con contexto</h2><p>Se muestran promedios de mediciones válidas. Los registros vacíos se excluyen del cálculo y se cuentan aparte; esto no representa un indicador oficial de salud ni una lectura en tiempo real.</p></div><a href="https://catalogo.datosabiertos.gob.pe/dataset/monitoreo-de-los-contaminantes-del-aire-en-lima-metropolitana-servicio-nacional-de-meteoro" target="_blank" rel="noreferrer">Ver fuente SENAMHI ↗</a></section>
        <footer><span>AireLima <b>·</b> Proyecto de portafolio por <a href="https://github.com/ryamunu">ryamunu</a></span><span>Datos históricos · Mar — May 2024</span></footer>
      </main>
    </div>`

  const select = document.querySelector<HTMLSelectElement>('#station-filter')!
  const focusControl = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
  select.addEventListener('change', () => { activeStation = select.value; render(); focusControl('#station-filter') })
  document.querySelector<HTMLButtonElement>('#reset-filter')!.addEventListener('click', () => { activeStation = 'all'; render(); focusControl('#station-filter') })
  document.querySelector<HTMLSelectElement>('#metric-filter')!.addEventListener('change', event => { activeMetric = (event.target as HTMLSelectElement).value as MetricKey; render(); focusControl('#metric-filter') })
  document.querySelectorAll<HTMLElement>('.metric-card').forEach(card => {
    const activate = () => { activeMetric = card.dataset.metric as MetricKey; render(); focusControl(`.metric-card[data-metric="${activeMetric}"]`) }
    card.addEventListener('click', activate)
    card.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate() } })
  })
  document.querySelectorAll<HTMLTableRowElement>('tr[data-station]').forEach(row => {
    const choose = () => {
      activeStation = row.dataset.station!
      render()
      focusControl('#station-filter')
      document.querySelector('#station-filter')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    row.addEventListener('click', choose)
    row.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose() } })
  })

  const newMap = L.map('map', { scrollWheelZoom: false, zoomControl: true }).setView([-12.08, -77.04], 10)
  map = newMap
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(newMap)
  stations.forEach(station => {
    const marker = L.circleMarker([station.lat, station.lon], { radius: 7, color: '#0b1326', weight: 2, fillColor: '#4fdbc8', fillOpacity: .96 }).addTo(newMap)
    marker.bindPopup(`<strong>${titleCase(station.name)}</strong><br>${titleCase(station.district)}<br>Promedio PM2.5: ${number(station.pm25)} µg/m³`)
    if (station.id === activeStation) marker.openPopup()
  })
  window.setTimeout(() => map?.invalidateSize(), 80)
}

async function start() {
  app.innerHTML = '<div class="loading"><span class="loading-mark">a.</span><p>Cargando mediciones de Lima…</p></div>'
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/air_quality_sample.csv`)
    if (!response.ok) throw new Error(`No se pudo cargar la muestra (${response.status}).`)
    readings = parseCsv(await response.text())
    const grouped = new Map<string, Reading[]>()
    for (const row of readings) { const values = grouped.get(row.station_id) ?? []; values.push(row); grouped.set(row.station_id, values) }
    stations = [...grouped].map(([id, rows]) => ({ id, name: rows[0].station, district: rows[0].district, lat: rows[0].latitude, lon: rows[0].longitude, count: rows.length, pm25: average(rows.map(row => row.pm25_ug_m3)) }))
    render()
  } catch (error) {
    app.innerHTML = `<div class="load-error"><span class="brand-mark">a.</span><h1>No se pudieron cargar los datos</h1><p>${error instanceof Error ? error.message : 'Intenta recargar la página.'}</p><button onclick="location.reload()">Volver a intentar</button></div>`
  }
}

void start()
