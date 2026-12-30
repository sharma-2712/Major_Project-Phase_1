import { useState } from 'react'
import { Activity, Gauge, Thermometer, Zap } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import { Panel } from '../components/Panel.jsx'
import EmptyChart from '../components/EmptyChart.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'
import HardwareTelemetryPanel from '../components/HardwareTelemetryPanel.jsx'

const signals = [
  { title: 'Vibration versus time', signal: 'Vibration', unit: 'Amplitude', icon: Activity, color: '#35c3d4' },
  { title: 'Current versus time', signal: 'Current', unit: 'A', icon: Zap, color: '#f3b94f' },
  { title: 'Voltage versus time', signal: 'Voltage', unit: 'V', icon: Zap, color: '#8c82f7' },
  { title: 'RPM versus time', signal: 'RPM', unit: 'RPM', icon: Gauge, color: '#52c998' },
  { title: 'Temperature versus time', signal: 'Temperature', unit: '°C', icon: Thermometer, color: '#ed777c' },
]

export default function MonitoringPage() {
  const [recordingId, setRecordingId] = useState('')
  const { data: pageData, loading, error } = useApi('/recordings?limit=100&sort=timestamp_desc')
  const selected = pageData?.find((record) => record.recordingId === recordingId) || pageData?.[0]
  return <>
    <PageHeader eyebrow="OPERATIONS / MOTOR" title="Motor monitoring" subtitle="Review recording metadata and saved anomaly scores. Raw waveforms are not exposed by this API yet." action={<span className="select-shell"><span>Recording</span><select aria-label="Recording selection" value={selected?.recordingId || ''} disabled={loading || !pageData?.length} onChange={(event) => setRecordingId(event.target.value)}><option value="">Select recording</option>{pageData?.map((record) => <option key={record.recordingId} value={record.recordingId}>{record.recordingId}</option>)}</select></span>}/>
    <HardwareTelemetryPanel/>
    <InfoCallout>Chart panels show explicit no-data states until raw waveform and operating telemetry endpoints are connected. Recording metadata and saved Phase 3 scores below come from the project files.</InfoCallout>
    {error && <ErrorState message={error}/>}{loading && <LoadingState label="Loading recording list"/>}
    {selected && <Panel title="Selected recording" subtitle="Metadata from the project manifest and saved Phase 3 score" className="selected-recording-panel"><div className="selected-recording-grid"><div><span>RECORDING ID</span><strong>{selected.recordingId}</strong></div><div><span>EXPERIMENTAL STAGE</span><strong>Stage {selected.experimentalStage}</strong></div><div><span>TIMESTAMP</span><strong>{selected.timestamp || 'Not available'}</strong></div><div><span>ANOMALY SCORE</span><strong>{selected.anomalyScore?.toFixed(6) ?? 'Not available'}</strong></div><div><span>REFERENCE GROUP</span><strong>{selected.referencePartition?.replaceAll('_', ' ') || 'Not recorded'}</strong></div><div><span>WARNING</span><strong>{selected.warningLevel?.replaceAll('_', ' ') || 'Unavailable'}</strong></div></div><div className="selected-recording-footer"><StatusBadge tone="cyan">{selected.scoreSource?.replaceAll('_', ' ') || 'Dataset record'}</StatusBadge><span>Experimental stage is metadata, not a motor health label.</span></div></Panel>}
    <div className="chart-grid">{signals.map(({ title, signal, unit, icon: Icon, color }) => <Panel key={signal} title={title} subtitle={`${signal} channel`} action={<Icon size={16} className="panel-icon-muted"/>} className="signal-panel"><EmptyChart title={signal} unit={unit} color={color}/></Panel>)}</div>
  </>
}
