import { Download, FileClock, Search } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { Panel } from '../components/Panel.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'

const columns = ['Date / time', 'Recording ID', 'Anomaly score', 'Warning status', 'Experimental stage', 'Reference partition']
const toneFor = (warning) => warning === 'normal_like_behaviour' ? 'green' : warning === 'deviation_warning' ? 'amber' : warning === 'severe_anomaly_warning' ? 'red' : 'neutral'
const displayWarning = (warning) => warning ? warning.replaceAll('_', ' ') : 'Unavailable'

export default function ReportsPage() {
  const dataset = useApi('/recordings?limit=100&sort=timestamp_desc')
  const history = useApi('/history?limit=100')
  const records = dataset.data || []
  const analyses = history.data || []
  return <>
    <PageHeader eyebrow="RECORDS / AUDIT TRAIL" title="Historical reports" subtitle="Saved dataset scores and persisted analysis history." action={<button className="button-secondary" disabled><Download size={15}/>Export report</button>}/>
    <InfoCallout>Dataset rows are saved Phase 3 recording summaries. MongoDB history contains analyses submitted through this API. Neither is live telemetry or a health/fault label.</InfoCallout>
    {dataset.error && <ErrorState message={`Could not load dataset recording history: ${dataset.error}`}/>}
    <Panel title="Dataset recording history" subtitle="Actual Phase 3 recording-level score summaries" action={<span className="history-count">{dataset.loading ? 'Loading…' : `${dataset.data?.length || 0} of ${dataset.data?.length ? 'up to 100' : '0'} loaded`}</span>} className="history-panel">
      <div className="table-tools"><div className="search-box"><Search size={15}/><input aria-label="Search recording history" placeholder="Search recording ID" value="" disabled/></div><span className="table-source-note">Sorted by recording timestamp</span></div>
      {dataset.loading ? <LoadingState label="Loading dataset score summaries"/> : records.length ? <div className="table-scroll"><table className="history-table"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{records.map((record) => <tr key={record.recordingId}><td>{record.timestamp ? new Date(record.timestamp).toLocaleString() : '—'}</td><td className="record-id-cell">{record.recordingId}</td><td>{record.anomalyScore?.toFixed(6) ?? '—'}</td><td><StatusBadge tone={toneFor(record.warningLevel)}>{displayWarning(record.warningLevel)}</StatusBadge></td><td>Stage {record.experimentalStage}</td><td>{record.referencePartition?.replaceAll('_', ' ') || 'not available'}</td></tr>)}</tbody></table></div> : <div className="table-empty"><div className="table-empty-icon"><FileClock size={20}/></div><strong>No recording summaries returned</strong><span>Check that the dataset and Phase 3 result files are available.</span></div>}
      <div className="table-foot"><span>{dataset.data?.length || 0} rows in this response</span><span>Recording IDs and stage metadata are never model input features.</span></div>
    </Panel>
    <Panel title="Persisted API analysis history" subtitle="MongoDB records created or updated by POST /api/analyze" action={<span className="history-count">{history.loading ? 'Loading…' : `${analyses.length} loaded`}</span>}>
      {history.error ? <ErrorState message={history.error}/> : history.loading ? <LoadingState label="Loading MongoDB analysis history"/> : analyses.length ? <div className="table-scroll"><table className="history-table"><thead><tr><th>Analysis time</th><th>Recording ID</th><th>Score</th><th>Warning</th><th>Model version</th></tr></thead><tbody>{analyses.map((item) => <tr key={`${item.recordingId}-${item.modelVersion}`}><td>{item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '—'}</td><td className="record-id-cell">{item.recordingId}</td><td>{item.anomalyScore?.toFixed(6) ?? '—'}</td><td><StatusBadge tone={toneFor(item.warningLevel)}>{displayWarning(item.warningLevel)}</StatusBadge></td><td>{item.modelVersion}</td></tr>)}</tbody></table></div> : <div className="empty-inline"><FileClock size={16}/>No API analyses have been persisted.</div>}
    </Panel>
  </>
}
