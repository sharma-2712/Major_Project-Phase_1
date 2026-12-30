import { CircleHelp, Database, Globe2, LockKeyhole, ServerCog } from 'lucide-react'
import PageHeader from '../components/PageHeader.jsx'
import InfoCallout from '../components/InfoCallout.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { Panel } from '../components/Panel.jsx'
import { ErrorState, LoadingState } from '../components/RequestState.jsx'
import useApi from '../hooks/useApi.js'

const services = [
  { name: 'React frontend', url: 'http://localhost:5173', status: 'Development UI', icon: Globe2 },
  { name: 'Express API', url: 'http://localhost:5000/api', status: 'Integration pending', icon: ServerCog },
  { name: 'FastAPI ML service', url: 'http://localhost:8000', status: 'Integration pending', icon: Database },
]

export default function SettingsPage() {
  const health = useApi('/health')
  const database = health.data?.database
  const ml = health.data?.mlService
  return <>
    <PageHeader eyebrow="SYSTEM / PREFERENCES" title="Settings" subtitle="Local service configuration and workspace status." action={<StatusBadge tone="neutral">Read-only setup</StatusBadge>}/>
    <InfoCallout>Settings are informational in this UI phase. Environment files and service endpoints are configured locally; this page does not read or expose secrets.</InfoCallout>
    {health.loading && <LoadingState label="Checking backend and ML service health"/>}{health.error && <ErrorState message={health.error}/>}
    <Panel title="Local services" subtitle="Configured endpoints and backend health"><div className="service-list">{services.map(({ name, url, status, icon: Icon }) => {
      const service = name === 'Express API' ? health.data : name === 'FastAPI ML service' ? ml : null
      const isAvailable = name === 'React frontend' || (name === 'Express API' ? health.data?.service === 'express-api' : ml?.reachable)
      const detail = name === 'Express API' && service ? `API ${service.status}; MongoDB ${database?.connected ? 'connected' : database?.configured ? 'disconnected' : 'not configured'}` : name === 'FastAPI ML service' && service ? service.model_loaded ? `Model loaded · ${service.n_features} features` : 'Service reachable; model unavailable' : status
      return <div className="service-row" key={name}><div className="service-icon"><Icon size={17}/></div><div className="service-copy"><strong>{name}</strong><span>{url} · {detail}</span></div><StatusBadge tone={isAvailable ? 'green' : 'neutral'}>{health.loading ? 'Checking' : isAvailable ? 'Available' : 'Not connected'}</StatusBadge></div>
    })}</div></Panel>
    <div className="two-column-grid settings-bottom">
      <Panel title="Workspace mode" subtitle="Current interface profile"><div className="setting-value"><div className="setting-value-icon"><Database size={18}/></div><div><strong>Dataset Demonstration</strong><span>Historical and live data integrations are not connected.</span></div></div></Panel>
      <Panel title="Privacy and credentials" subtitle="Local configuration only"><div className="setting-value"><div className="setting-value-icon"><LockKeyhole size={18}/></div><div><strong>Secrets stay in local environment files</strong><span>No credentials are displayed or stored in this UI.</span></div><CircleHelp size={16} className="panel-icon-muted"/></div></Panel>
    </div>
  </>
}
