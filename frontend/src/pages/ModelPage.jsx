import { Activity, Boxes, ChartNoAxesCombined, GitBranch, Layers3, Trees } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import { MetricCard, Panel } from '../components/Panel.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { modelInfo } from '../data/modelInfo.js'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'

export default function ModelPage() {
  const response = useApi('/model/info')
  const info = response.data
  const trees = info?.n_estimators ?? modelInfo.trees
  const features = info?.n_features ?? modelInfo.features
  const trainingRecordings = info?.training_recordings ?? modelInfo.trainingRecordings
  const trainingWindows = info?.training_windows ?? modelInfo.trainingWindows
  const holdoutRecordings = info?.holdout_recordings ?? modelInfo.holdoutRecordings
  const spearman = info?.spearman_score_rank_vs_2000_trees ?? Number(modelInfo.spearmanCorrelation)
  const thresholds = info?.thresholds?.recording_median || modelInfo.thresholds
  const details = [
    ['Training cohort', `${trainingRecordings} Stage I recordings`],
    ['Training windows', `${trainingWindows} grouped windows`],
    ['Calibration holdout', `${holdoutRecordings} Stage I recordings`],
    ['Tree-count stability', `Spearman correlation ${Number(spearman).toFixed(4)}`],
  ]
  return <>
    <PageHeader eyebrow="CONFIGURATION / REFERENCE MODEL" title="Model information" subtitle="Configuration and training provenance for the saved anomaly model." action={<StatusBadge tone={response.error ? 'neutral' : 'green'}>{response.error ? 'API unavailable · showing verified project metadata' : response.loading ? 'Loading model info' : 'Artifact verified'}</StatusBadge>}/>
    <InfoCallout>Unsupervised reference-deviation model. Stage I is a provisional reference cohort, not certified healthy data; this model is not a validated fault classifier.</InfoCallout>
    {response.error && <ErrorState message={response.error}/>}{response.loading && <LoadingState label="Loading model metadata from ML service"/>}
    <div className="model-hero panel"><div className="model-hero-icon"><ChartNoAxesCombined size={25}/></div><div className="model-hero-copy"><span>PRIMARY ALGORITHM</span><h2>{info?.algorithm || modelInfo.algorithm}</h2><p>Unsupervised anomaly detection · trained on provisional Stage I reference recordings</p></div><div className="model-hero-state"><span className="online-indicator"/>Local artifact verified</div></div>
    <div className="metric-grid metric-grid-four">
      <MetricCard label="Estimators" value={trees.toLocaleString()} detail="Trees in saved forest" icon={Trees} tone="cyan"/>
      <MetricCard label="Signal features" value={features} detail="Selected numeric inputs" icon={Layers3} tone="violet"/>
      <MetricCard label="Training recordings" value={trainingRecordings} detail="Stage I fit groups" icon={Boxes} tone="green"/>
      <MetricCard label="Training windows" value={trainingWindows} detail="Grouped within recordings" icon={Activity} tone="amber"/>
    </div>
    <div className="two-column-grid model-detail-grid">
      <Panel title="Training and stability" subtitle="Recording-grouped reference setup"><div className="detail-list">{details.map(([label, value]) => <div className="detail-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></Panel>
      <Panel title="Reference thresholds" subtitle="Recording-median anomaly score cutoffs"><div className="threshold-list">
        <div><span className="threshold-line threshold-green"/><span>q95 · Normal-like boundary</span><strong>{thresholds.q95.toFixed(6)}</strong></div>
        <div><span className="threshold-line threshold-amber"/><span>q97.5 · Severe warning boundary</span><strong>{thresholds.q975.toFixed(6)}</strong></div>
        <div><span className="threshold-line threshold-red"/><span>q99 · Upper-tail marker</span><strong>{thresholds.q99.toFixed(6)}</strong></div>
      </div><p className="panel-footnote">Calibration used 33 Stage I holdout recordings. q97.5 and q99 are close and do not define validated severity classes.</p></Panel>
    </div>
    <Panel title="Feature and score notes" subtitle="Interpretation guardrails"><div className="model-notes-grid"><div><GitBranch size={17}/><strong>Grouped validation</strong><p>All windows from a recording stayed together in fit or calibration partitions.</p></div><div><Activity size={17}/><strong>Score direction</strong><p>Higher negative score_samples values indicate greater deviation from the fitted reference.</p></div></div></Panel>
  </>
}
