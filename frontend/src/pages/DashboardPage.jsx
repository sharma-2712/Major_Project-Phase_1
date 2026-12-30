import { Activity, AlertTriangle, Boxes, Cpu, Gauge, Radio } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import { MetricCard, Panel } from '../components/Panel.jsx'
import EmptyChart from '../components/EmptyChart.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'
import HardwareTelemetryPanel from '../components/HardwareTelemetryPanel.jsx'

function warningTitle(level) {
  return ({ normal_like_behaviour: 'Normal-like', deviation_warning: 'Deviation warning', severe_anomaly_warning: 'Severe anomaly' })[level] || 'Unavailable'
}

function warningTone(level) {
  return ({ normal_like_behaviour: 'green', deviation_warning: 'amber', severe_anomaly_warning: 'red' })[level] || 'neutral'
}

export default function DashboardPage() {
  const { data, loading, error } = useApi('/dashboard/summary')
  const health = useApi('/health')
  const latest = data?.latestDatasetRecording
  const stages = data?.stageComparison || []
  return <>
    <PageHeader eyebrow="OVERVIEW / SYSTEM STATUS" title="Dashboard" subtitle={`Predictive maintenance workspace for ${data?.motor?.identification || 'FF180-2386'}.`} action={<StatusBadge tone="cyan">{data?.mode || 'Dataset Demonstration'}</StatusBadge>}/>
    <InfoCallout>Dataset scores below are saved Phase 3 results. They describe deviation from a provisional Stage I reference and are not live readings or confirmed physical fault diagnoses.</InfoCallout>
    {error && <ErrorState message={error}/>}
    <div className="metric-grid metric-grid-four">
      <MetricCard label="Motor identification" value={data?.motor?.identification || 'FF180-2386'} detail="Brushed PMDC motor" icon={Activity} tone="cyan"/>
      <MetricCard label="Latest dataset warning" value={loading ? 'Loading…' : warningTitle(latest?.warningLevel)} detail={latest ? `${latest.recordingId} · Stage ${latest.experimentalStage}` : 'No saved score available'} icon={AlertTriangle} tone={warningTone(latest?.warningLevel)} badge={latest && <StatusBadge tone={warningTone(latest.warningLevel)}>Phase 3 saved</StatusBadge>}/>
      <MetricCard label="Latest anomaly score" value={latest?.anomalyScore?.toFixed(6) ?? (loading ? 'Loading…' : '—')} detail={`Recording median q95 · ${data?.thresholds?.recordingMedian?.q95?.toFixed(6) ?? '—'}`} icon={Gauge} tone="violet"/>
      <MetricCard label="Dataset recordings" value={data?.dataset?.totalRecordings ?? (loading ? 'Loading…' : '—')} detail="F.A.I.R. recordings in project" icon={Boxes} tone="green"/>
    </div>
    <div className="dashboard-grid">
      <Panel title="Signal overview" subtitle="Vibration channel · waveform API not connected" action={<span className="panel-tag"><span className="tag-dot"/>No telemetry</span>} className="overview-panel"><EmptyChart title="Vibration" unit="Amplitude" compact/></Panel>
      <Panel title="System readiness" subtitle="Connected service status">
        <div className="readiness-list">
          <div className="readiness-row"><span className="readiness-icon ready"><Cpu size={16}/></span><div><strong>Isolation Forest service</strong><small>{data?.model ? `${data.model.nEstimators?.toLocaleString()} trees / ${data.model.featureCount} features · ${data.model.modelVersion}` : 'Checking project model metadata'}</small></div><StatusBadge tone={health.data?.mlService?.model_loaded ? 'green' : 'neutral'}>{health.loading ? 'Checking' : health.data?.mlService?.model_loaded ? 'Loaded' : 'Unavailable'}</StatusBadge></div>
          <div className="readiness-row"><span className="readiness-icon idle"><Radio size={16}/></span><div><strong>Live telemetry</strong><small>USB sensor and Atlas status shown below</small></div><StatusBadge tone="cyan">Integrated</StatusBadge></div>
          <div className="readiness-row"><span className="readiness-icon idle"><Activity size={16}/></span><div><strong>Prediction API</strong><small>Use Analyze to submit a real dataset recording</small></div><StatusBadge tone="cyan">API integrated</StatusBadge></div>
        </div>
      </Panel>
    </div>
    <HardwareTelemetryPanel/>
    <Panel title="Stage comparison" subtitle="Saved Phase 3 scores; Stage I uses calibration holdout recordings only" className="stage-panel">
      {loading ? <LoadingState label="Loading stage summaries"/> : stages.length ? <div className="table-scroll"><table className="history-table stage-table"><thead><tr><th>Experimental stage</th><th>Recordings evaluated</th><th>Median recording score</th><th>Windows over q95</th><th>Interpretation scope</th></tr></thead><tbody>{stages.map((row) => <tr key={row.stageId}><td><strong>Stage {row.stageId}</strong></td><td>{row.recordingsEvaluated}</td><td>{row.medianRecordingAnomalyScore?.toFixed(6) ?? '—'}</td><td>{row.anomalousWindowPercentQ95?.toFixed(2) ?? '—'}%</td><td className="stage-note-cell">{row.evaluationNote}</td></tr>)}</tbody></table></div> : <div className="empty-inline"><Boxes size={17}/>No stage comparison data returned.</div>}
      <p className="panel-footnote">Stage IDs are experimental conditions, not health labels. Voltage, RPM, and temperature can influence score differences.</p>
    </Panel>
  </>
}
