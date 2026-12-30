import { lazy, Suspense, useState } from 'react'
import { Activity, AudioLines, ChartNoAxesCombined, ListFilter } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import { MetricCard, Panel } from '../components/Panel.jsx'
import EmptyChart from '../components/EmptyChart.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'

const FrequencyFeatureChart = lazy(() => import('../components/FrequencyFeatureChart.jsx'))

const featureColumns = [
  ['vibration_standard_deviation', 'Vibration Ïƒ'], ['vibration_crest_factor', 'Vibration crest'],
  ['vibration_dominant_frequency_hz', 'Vibration dominant Hz'], ['current_standard_deviation', 'Current Ïƒ'],
  ['current_dominant_frequency_hz', 'Current dominant Hz'], ['voltage_standard_deviation', 'Voltage Ïƒ'],
]

export default function SignalAnalysisPage() {
  const [recordingId, setRecordingId] = useState('')
  const recordings = useApi('/recordings?limit=100&sort=timestamp_desc')
  const selected = recordings.data?.find((record) => record.recordingId === recordingId) || recordings.data?.[0]
  const featurePath = selected ? `/recordings/${encodeURIComponent(selected.recordingId)}/features` : null
  const featureData = useApi(featurePath, Boolean(selected))
  const windows = featureData.data?.windows || []
  return <>
    <PageHeader eyebrow="ENGINEERING / SIGNALS" title="Signal analysis" subtitle="Phase 2 feature windows from the selected F.A.I.R. recording." action={<span className="select-shell"><span>Recording</span><select aria-label="Select recording" value={selected?.recordingId || ''} disabled={recordings.loading || !recordings.data?.length} onChange={(event) => setRecordingId(event.target.value)}><option value="">Select recording</option>{recordings.data?.map((record) => <option key={record.recordingId} value={record.recordingId}>{record.recordingId}</option>)}</select></span>}/>
    <InfoCallout>Feature values and frequency features below come from the saved Phase 2 feature dataset. Raw time-domain waveform samples are not served by the current API.</InfoCallout>
    {recordings.error && <ErrorState message={recordings.error}/>}{featureData.error && <ErrorState message={featureData.error}/>}
    {recordings.loading && <LoadingState label="Loading recording list"/>}{selected && featureData.loading && <LoadingState label="Loading extracted features"/>}
    <div className="metric-grid metric-grid-three signal-metrics">
      <MetricCard label="Selected recording" value={selected ? selected.recordingId.replace('MOTOR-DC_', '') : recordings.loading ? 'Loadingâ€¦' : 'None'} detail={selected ? `Stage ${selected.experimentalStage} Â· ${selected.timestamp || 'timestamp unavailable'}` : 'No project recording selected'} icon={ListFilter} tone="cyan"/>
      <MetricCard label="Signal channels" value="3" detail="Vibration Â· Current Â· Voltage" icon={Activity} tone="violet"/>
      <MetricCard label="Extracted windows" value={windows.length || (featureData.loading ? 'Loadingâ€¦' : 'â€”')} detail="1-second windows Â· 50% overlap" icon={ChartNoAxesCombined} tone="amber"/>
    </div>
    <div className="two-column-grid">
      <Panel title="Time-domain signal" subtitle="Amplitude across the selected recording" action={<span className="panel-tag">RAW WAVEFORM UNAVAILABLE</span>}><EmptyChart title="Signal" unit="Amplitude"/></Panel>
      <Panel title="Frequency features by window" subtitle="Vibration dominant frequency and spectral centroid" action={<AudioLines size={16} className="panel-icon-muted"/>}>{windows.length ? <Suspense fallback={<LoadingState label="Loading chart"/>}><FrequencyFeatureChart windows={windows}/></Suspense> : <div className="feature-empty"><AudioLines size={20}/><strong>No frequency features loaded</strong><span>Select a recording or check the API connection.</span></div>}</Panel>
    </div>
    <Panel title="Feature summary" subtitle={selected ? `${selected.recordingId} Â· Phase 2 extracted values` : 'Select a project recording'}>
      {windows.length ? <div className="table-scroll"><table className="history-table feature-table"><thead><tr><th>Window</th><th>Start (s)</th>{featureColumns.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead><tbody>{windows.map((window) => <tr key={window.windowIndex}><td>Window {window.windowIndex + 1}</td><td>{window.windowStartSeconds?.toFixed(3) ?? 'â€”'}</td>{featureColumns.map(([key]) => <td key={key}>{window.features[key]?.toFixed(5) ?? 'â€”'}</td>)}</tr>)}</tbody></table></div> : !recordings.loading && <div className="feature-empty"><ChartNoAxesCombined size={20}/><strong>No feature summary available</strong><span>Connect the dataset API to load existing Phase 2 features.</span></div>}
    </Panel>
  </>
}




