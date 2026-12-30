import { lazy, Suspense } from 'react'
import { ChartNoAxesColumn } from 'lucide-react'

const LinePlot = lazy(() => import('./LinePlot.jsx'))

export default function EmptyChart({ title, unit, color = '#35c3d4', compact = false }) {
  const data = { labels: [], datasets: [{ label: title, data: [], borderColor: color, pointRadius: 0, tension: 0.3 }] }
  return <div className={`chart-wrap${compact ? ' chart-compact' : ''}`} role="img" aria-label={`${title} chart. No measurements available.`}>
    <Suspense fallback={<div className="chart-loading"/>}><LinePlot data={data}/></Suspense>
    <div className="chart-empty"><span className="chart-empty-icon"><ChartNoAxesColumn size={17}/></span><strong>No {title.toLowerCase()} data</strong><span>Telemetry is not connected</span></div>
    {unit && <span className="chart-unit">{unit}</span>}
  </div>
}
