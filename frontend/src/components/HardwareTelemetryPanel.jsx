import { Activity, Cable, Database, Droplets, Thermometer, Zap } from 'lucide-react'
import { Panel, MetricCard } from './Panel.jsx'
import StatusBadge from './StatusBadge.jsx'
import { ErrorState, LoadingState } from './RequestState.jsx'
import LinePlot from './LinePlot.jsx'
import useHardwareTelemetry from '../hooks/useHardwareTelemetry.js'
import { isHardwareReadingStale, parseServerReceivedAt } from '../utils/hardwareFreshness.js'

function shown(value, places = 3, unit = '') {
  return typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(places)}${unit}` : 'Unavailable'
}

function sensorTone(status) {
  return status?.startsWith('sampled') ? 'green' : status ? 'amber' : 'neutral'
}

function historyChart(history, keys, colors, labels) {
  const ordered = [...history].reverse()
  return {
    labels: ordered.map((item) => {
      const date = parseServerReceivedAt(item)
      return date ? date.toLocaleTimeString() : `t=${item.timestamp_ms}`
    }),
    datasets: keys.map((key, index) => ({
      label: labels[index],
      data: ordered.map((item) => typeof item[key] === 'number' && Number.isFinite(item[key]) ? item[key] : null),
      borderColor: colors[index],
      backgroundColor: colors[index],
      borderWidth: 1.6,
      pointRadius: 0,
      tension: 0.2,
      spanGaps: false,
    })),
  }
}

function chartOptions(unit) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { intersect: false, mode: 'index' },
    plugins: { legend: { display: true, labels: { color: '#8290a1', boxWidth: 8, font: { size: 9 } } } },
    scales: {
      x: { grid: { color: 'rgba(148,163,184,.06)' }, ticks: { color: '#64748b', maxTicksLimit: 6, maxRotation: 0 }, border: { display: false } },
      y: { title: { display: true, text: unit, color: '#69798a', font: { size: 9 } }, grid: { color: 'rgba(148,163,184,.07)' }, ticks: { color: '#64748b', maxTicksLimit: 5 }, border: { display: false } },
    },
  }
}

function HistoricalChart({ title, unit, history, keys, colors, labels }) {
  const hasValues = history.some((item) => keys.some((key) => typeof item[key] === 'number' && Number.isFinite(item[key])))
  return <Panel title={title} subtitle={`Persisted ESP32 history · ${unit}`} className="hardware-chart-panel">
    {hasValues ? <div className="hardware-chart"><LinePlot data={historyChart(history, keys, colors, labels)} options={chartOptions(unit)}/></div> : <div className="empty-inline">No numeric values available in stored history.</div>}
  </Panel>
}

export default function HardwareTelemetryPanel() {
  const { status, latest, history, loading, error, lastRefreshAt } = useHardwareTelemetry()
  const serial = status?.serial
  const serialConnected = serial?.connection === 'connected'
  const databaseConnected = status?.database?.connected === true
  const statuses = latest?.sensor_status || {}
  const received = parseServerReceivedAt(latest)
  const stale = isHardwareReadingStale(latest)
  const readingTone = stale ? 'amber' : latest ? 'green' : 'neutral'

  return <>
    <Panel
      title="Live hardware telemetry"
      subtitle="ESP32 USB serial · newline-delimited JSON · 115200 baud"
      action={<div className="hardware-badges"><StatusBadge tone={serialConnected ? 'green' : 'red'}>{serial?.connection?.replaceAll('_', ' ') || 'checking USB'}</StatusBadge><StatusBadge tone={databaseConnected ? 'green' : 'red'}><Database size={10}/> Atlas {databaseConnected ? 'connected' : 'unavailable'}</StatusBadge></div>}
      className="hardware-telemetry-panel"
    >
      <div className="hardware-serial-meta">
        <span><Cable size={14}/> Port: {serial?.configuredPort || 'not configured'} · {serial?.baudRate || 115200} baud</span>
        <span>Latest stored reading: {received ? received.toLocaleTimeString() : 'unavailable'}{stale ? ' · stale' : ''}</span>
        <span>Last wire timestamp: {serial?.lastDeviceId || '—'} · {serial?.lastEsp32TimestampMs ?? '—'} ms · boot {serial?.lastBootId || 'legacy/unknown'}</span>
        <span>Readings stored: {serial?.insertedRecords ?? '—'} · malformed: {serial?.malformedLines ?? '—'}</span>
      </div>
      {error && <ErrorState message={`${error}${latest ? ' Showing the last available reading.' : ''}`}/>}
      {loading && <LoadingState label="Connecting to live hardware APIs"/>}
      {!loading && !latest && <div className="empty-inline"><Activity size={16}/>{databaseConnected ? 'No persisted hardware readings are available yet.' : 'Atlas is unavailable; no persisted hardware readings can be loaded.'}</div>}
      {latest && <>
        {!serialConnected && <div className="hardware-notice">USB serial is disconnected. The displayed values are the last stored reading and may be stale.</div>}
        {stale && <div className="hardware-notice">No recent stored reading was returned. Live values are stale; no values have been filled in.</div>}
        <div className="hardware-sensor-statuses">
          {['acs712', 'adxl345', 'dht11'].map((sensor) => <StatusBadge key={sensor} tone={sensorTone(statuses[sensor])}>{sensor}: {statuses[sensor] || 'unavailable'}</StatusBadge>)}
          <StatusBadge tone={readingTone}>{stale ? 'stale reading' : 'latest reading'}</StatusBadge>
        </div>
        <div className="metric-grid-four hardware-reading-grid">
          <MetricCard label="ACS712 current" value={shown(latest.current_a, 5, ' A')} icon={Zap} tone="amber" detail="Current accuracy unverified"/>
          <MetricCard label="ADXL345 X" value={shown(latest.accel_x_g, 4, ' g')} icon={Activity} tone="cyan" detail="Acceleration X axis"/>
          <MetricCard label="ADXL345 Y" value={shown(latest.accel_y_g, 4, ' g')} icon={Activity} tone="cyan" detail="Acceleration Y axis"/>
          <MetricCard label="ADXL345 Z" value={shown(latest.accel_z_g, 4, ' g')} icon={Activity} tone="cyan" detail="Acceleration Z axis"/>
          <MetricCard label="Vibration RMS" value={shown(latest.vibration_rms_g, 5, ' g')} icon={Activity} tone="violet" detail="Calculated from accelerometer window"/>
          <MetricCard label="Vibration peak-to-peak" value={shown(latest.vibration_p2p_g, 5, ' g')} icon={Activity} tone="violet" detail="Calculated from accelerometer window"/>
          <MetricCard label="Ambient temperature" value={shown(latest.temperature_c, 1, ' °C')} icon={Thermometer} tone="red" detail="DHT11 ambient air, not motor casing"/>
          <MetricCard label="Relative humidity" value={shown(latest.humidity_percent, 1, '%')} icon={Droplets} tone="green" detail="DHT11 ambient air"/>
        </div>
      </>}
      <p className="panel-footnote">Hardware readings are sensor telemetry only. They do not provide a confirmed motor fault diagnosis and are not sent to the F.A.I.R. Isolation Forest.</p>
    </Panel>

    {history.length > 0 && <>
      <div className="hardware-chart-grid">
        <HistoricalChart title="Current history" unit="A" history={history} keys={['current_a']} colors={['#f3b94f']} labels={['ACS712 current']}/>
        <HistoricalChart title="Acceleration axes" unit="g" history={history} keys={['accel_x_g', 'accel_y_g', 'accel_z_g']} colors={['#35c3d4', '#52c998', '#8c82f7']} labels={['X', 'Y', 'Z']}/>
        <HistoricalChart title="Vibration history" unit="g" history={history} keys={['vibration_rms_g', 'vibration_p2p_g']} colors={['#35c3d4', '#ed777c']} labels={['RMS', 'Peak-to-peak']}/>
        <HistoricalChart title="Ambient temperature history" unit="°C" history={history} keys={['temperature_c']} colors={['#ed777c']} labels={['DHT11 ambient temperature']}/>
        <HistoricalChart title="Humidity history" unit="%" history={history} keys={['humidity_percent']} colors={['#52c998']} labels={['DHT11 relative humidity']}/>
      </div>
      <div className="table-scroll hardware-history-wrap">
        <table className="history-table">
          <thead><tr><th>Received</th><th>Current (A)</th><th>Accel X (g)</th><th>Accel Y (g)</th><th>Accel Z (g)</th><th>Vibration RMS (g)</th><th>Vibration P2P (g)</th><th>Ambient °C</th><th>Humidity %</th></tr></thead>
          <tbody>{history.slice(0, 8).map((item) => <tr key={item.id}>
            <td>{parseServerReceivedAt(item)?.toLocaleTimeString() || '—'}</td>
            <td>{shown(item.current_a, 5)}</td><td>{shown(item.accel_x_g, 4)}</td><td>{shown(item.accel_y_g, 4)}</td><td>{shown(item.accel_z_g, 4)}</td>
            <td>{shown(item.vibration_rms_g, 5)}</td><td>{shown(item.vibration_p2p_g, 5)}</td><td>{shown(item.temperature_c, 1)}</td><td>{shown(item.humidity_percent, 1)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
    <p className="panel-footnote">Last API refresh: {lastRefreshAt ? new Date(lastRefreshAt).toLocaleTimeString() : 'pending'} · Historical charts use persisted Atlas records; missing numeric values remain gaps.</p>
  </>
}
