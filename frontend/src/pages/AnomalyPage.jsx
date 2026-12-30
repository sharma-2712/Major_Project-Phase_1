import { useState } from 'react'
import { AlertOctagon, ArrowDownRight, ArrowUpRight, CircleCheck, LoaderCircle, ShieldAlert } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { MetricCard, Panel } from '../components/Panel.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import { api, apiErrorMessage } from '../api/client.js'
import useApi from '../hooks/useApi.js'
import { modelInfo as fallbackModel } from '../data/modelInfo.js'
import useHardwareAnomaly from '../hooks/useHardwareAnomaly.js'
import { isHardwareReadingStale, parseServerReceivedAt } from '../utils/hardwareFreshness.js'

function warningFor(score, thresholds) {
  if (score == null) return null
  if (score <= thresholds.q95) return { label: 'Normal-like behaviour', tone: 'green' }
  if (score <= thresholds.q975) return { label: 'Deviation warning', tone: 'amber' }
  return { label: 'Severe anomaly warning', tone: 'red' }
}

export default function AnomalyPage() {
  const model = useApi('/model/info')
  const recordings = useApi('/recordings?limit=1&sort=timestamp_desc')
  const [analysis, setAnalysis] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [actionError, setActionError] = useState(null)
  const liveHardware = useHardwareAnomaly()
  const thresholdData = model.data?.thresholds?.recording_median
  const thresholds = thresholdData || fallbackModel.thresholds
  const latest = recordings.data?.[0]
  const score = analysis?.anomalyScore ?? analysis?.anomaly_score ?? latest?.anomalyScore ?? null
  const selectedId = analysis?.recordingId || latest?.recordingId
  const selectedStage = analysis?.experimentalStage || latest?.experimentalStage
  const activeWarning = analysis?.warningLevel || analysis?.warning_level || latest?.warningLevel || warningFor(score, thresholds)?.label
  const activeTone = activeWarning === 'normal_like_behaviour' || activeWarning === 'Normal-like behaviour' ? 'green'
    : activeWarning === 'deviation_warning' || activeWarning === 'Deviation warning' ? 'amber'
      : activeWarning ? 'red' : 'neutral'

  async function runAnalysis() {
    if (!latest) return
    setAnalyzing(true)
    setActionError(null)
    try {
      const response = await api.post('/analyze', { recordingId: latest.recordingId }, { timeout: 120000 })
      setAnalysis(response.data.data)
    } catch (error) { setActionError(apiErrorMessage(error)) } finally { setAnalyzing(false) }
  }

  const levels = [
    { tone: 'green', title: 'Normal-like behaviour', range: `Recording median ≤ ${thresholds.q95.toFixed(6)}`, icon: CircleCheck, detail: 'Within the provisional Stage I reference band.' },
    { tone: 'amber', title: 'Deviation warning', range: `>${thresholds.q95.toFixed(6)} to ≤ ${thresholds.q975.toFixed(6)}`, icon: AlertOctagon, detail: 'Above the q95 reference threshold.' },
    { tone: 'red', title: 'Severe anomaly warning', range: `Recording median > ${thresholds.q975.toFixed(6)}`, icon: ShieldAlert, detail: 'Above the q97.5 reference threshold.' },
  ]
  const hardwarePrediction = liveHardware.latest?.prediction
  const hardwareReading = liveHardware.latest?.reading
  const hardwareStale = isHardwareReadingStale(hardwareReading)
  const hardwareLabel = hardwareStale ? 'Stale hardware reading'
    : ({ within_reference: 'Within hardware reference', deviation_warning: 'Deviation from reference', severe_deviation_warning: 'Severe reference deviation' })[hardwarePrediction?.warning_level]
      || 'Awaiting hardware reference'
  const hardwareTone = hardwareStale ? 'amber'
    : hardwarePrediction?.warning_level === 'within_reference' ? 'green'
      : hardwarePrediction?.warning_level === 'deviation_warning' ? 'amber'
        : hardwarePrediction?.warning_level === 'severe_deviation_warning' ? 'red' : 'neutral'
  return <>
    <PageHeader eyebrow="MODEL OUTPUT / INTERPRETATION" title="Anomaly detection" subtitle="Dataset demonstration · F.A.I.R. recordings scored against the provisional Stage I reference." action={latest && <button className="button-primary" onClick={runAnalysis} disabled={analyzing}>{analyzing && <LoaderCircle size={14} className="spin-icon"/>}{analyzing ? 'Analyzing…' : 'Analyze latest recording'}</button>}/>
    <InfoCallout tone="amber">This page scores F.A.I.R. dataset recordings; live ESP32 readings from Motor Monitoring are not model inputs. The current selection is {selectedId || 'loading'}{selectedStage ? ` · Stage ${selectedStage}` : ''} with an unknown physical health label. Its anomaly warning means deviation from the Stage I dataset reference, not a confirmed fault in your connected motor. Thresholds are provisional, calibrated on 33 Stage I holdout recordings.</InfoCallout>
    <Panel title="Live motor reference check" subtitle="Separate hardware-specific model · ADXL345 vibration summaries only" action={<StatusBadge tone={liveHardware.info?.available ? 'cyan' : liveHardware.error ? 'red' : 'amber'}>{liveHardware.info?.available ? 'reference loaded' : liveHardware.error ? 'service unavailable' : 'baseline required'}</StatusBadge>}>
      {liveHardware.error && <ErrorState message={`Live hardware inference unavailable: ${liveHardware.error}`}/>}
      {liveHardware.loading && <LoadingState label="Checking hardware reference model"/>}
      {!liveHardware.loading && !liveHardware.error && !liveHardware.info?.available && <div className="simple-copy"><p>No hardware reference model has been trained yet. The F.A.I.R. model cannot score ESP32 readings because its 23 vibration/current/voltage features are incompatible with the hardware summaries.</p><p>To enable a live reference-relative result, capture two separate steady, known-normal runs after uploading firmware that reports a boot ID. Until then, no live motor health status is inferred.</p></div>}
      {liveHardware.info?.available && hardwarePrediction && <>
        <div className="metric-grid metric-grid-three">
          <MetricCard label={hardwareStale ? 'Latest hardware reference result' : 'Live motor reference result'} value={hardwareStale ? 'Stale' : hardwareLabel} detail={`Score ${hardwarePrediction.anomaly_score.toFixed(6)} · received ${parseServerReceivedAt(hardwareReading)?.toLocaleTimeString() || 'time unavailable'}`} icon={ShieldAlert} tone={hardwareTone} badge={<StatusBadge tone={hardwareTone}>{hardwareLabel}</StatusBadge>}/>
          <MetricCard label="Vibration RMS" value={hardwareReading?.vibration_rms_g == null ? 'Unavailable' : `${hardwareReading.vibration_rms_g.toFixed(6)} g`} detail="ADXL345 summary" icon={AlertOctagon} tone="cyan"/>
          <MetricCard label="Vibration peak-to-peak" value={hardwareReading?.vibration_p2p_g == null ? 'Unavailable' : `${hardwareReading.vibration_p2p_g.toFixed(6)} g`} detail="ADXL345 summary" icon={ArrowUpRight} tone="violet"/>
        </div>
        <p className="panel-footnote">Reference-relative warning only. It is not a confirmed fault diagnosis. ACS712 current is excluded because its accuracy is unverified; DHT11 measures ambient air.</p>
      </>}
      {liveHardware.info?.available && !hardwarePrediction && !liveHardware.error && !liveHardware.loading && <div className="empty-inline">No persisted vibration reading is currently available for scoring.</div>}
    </Panel>
    {model.error && <ErrorState message={`Could not load model threshold metadata: ${model.error}`}/>}
    {recordings.error && <ErrorState message={`Could not load dataset recordings: ${recordings.error}`}/>}
    {actionError && <ErrorState message={actionError}/>}
    <div className="metric-grid metric-grid-three">
      <MetricCard label={analysis ? 'New F.A.I.R. dataset analysis' : 'Latest saved F.A.I.R. dataset score'} value={score?.toFixed(6) ?? (recordings.loading ? 'Loading…' : '—')} detail={analysis ? `${analysis.recordingId} · Stage ${analysis.experimentalStage || 'unknown'} · ${analysis.windowCount} windows · health label unknown` : latest ? `${latest.recordingId} · Stage ${latest.experimentalStage} · health label unknown · saved Phase 3` : 'No recording score available'} icon={ShieldAlert} tone="violet" badge={activeWarning && <StatusBadge tone={activeTone}>{activeWarning.replaceAll('_', ' ')}</StatusBadge>}/>
      <MetricCard label="Reference q95" value={thresholds.q95.toFixed(6)} detail="Recording median score" icon={ArrowUpRight} tone="amber"/>
      <MetricCard label="Reference q97.5" value={thresholds.q975.toFixed(6)} detail="Recording median score" icon={ArrowDownRight} tone="red"/>
    </div>
    {recordings.loading && <LoadingState label="Loading latest dataset score"/>}
    <Panel title="Provisional warning levels" subtitle="Interpret after aggregating scores at recording or time-block level" className="warning-level-panel">
      <div className="level-list">{levels.map(({ tone, title, range, icon: Icon, detail }, index) => <div className={`level-row level-${tone}`} key={title}>
        <div className="level-number">0{index + 1}</div><div className={`level-icon ${tone}`}><Icon size={19}/></div><div className="level-copy"><strong>{title}</strong><small>{detail}</small></div><div className="level-range"><span>REFERENCE BAND</span><strong>{range}</strong></div>
      </div>)}</div>
      <div className="q99-note"><span>Upper-tail reference marker · q99</span><strong>{thresholds.q99.toFixed(6)}</strong><span>Not a separate validated severity class</span></div>
    </Panel>
    {analysis?.windowAnomalyScores && <Panel title="Recording window scores" subtitle="Scores from the existing Phase 2 1-second windows (50% overlap)"><div className="window-score-list">{analysis.windowAnomalyScores.map((value, index) => <div key={index}><span>Window {index + 1}</span><strong>{value.toFixed(6)}</strong></div>)}</div></Panel>}
    <div className="two-column-grid anomaly-notes">
      <Panel title="Score direction" subtitle="How to read the model output"><div className="simple-copy"><p>The service score is the negative of scikit-learn <code>score_samples</code>. A higher anomaly score means the feature window is more unusual relative to the fitted Stage I reference.</p><p>Window scores overlap in time. Use a recording-level median and persistence context rather than treating every window as an independent event.</p></div></Panel>
      <Panel title="Operating context" subtitle="What a warning can and cannot tell you"><div className="simple-copy"><p>A score shift may reflect changes in operating conditions, including voltage, current, RPM, and temperature, as well as changes in motor behaviour.</p><p>A warning is a prompt for review and additional measurement. It is not a finding of degradation or motor failure.</p></div></Panel>
    </div>
  </>
}
