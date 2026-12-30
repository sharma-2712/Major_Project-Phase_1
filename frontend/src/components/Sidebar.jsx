import { NavLink } from 'react-router-dom'
import { Activity, AudioWaveform, ChartNoAxesCombined, FileClock, Gauge, Settings, SlidersHorizontal, Waves } from 'lucide-react'

const navigation = [
  { to: '/', label: 'Dashboard', icon: Gauge, end: true },
  { to: '/monitoring', label: 'Motor Monitoring', icon: Activity },
  { to: '/anomalies', label: 'Anomaly Detection', icon: AudioWaveform },
  { to: '/signals', label: 'Signal Analysis', icon: Waves },
  { to: '/reports', label: 'Historical Reports', icon: FileClock },
  { to: '/model', label: 'Model Information', icon: ChartNoAxesCombined },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  return <aside className="sidebar-shell">
    <div className="brand-block">
      <div className="brand-mark"><SlidersHorizontal size={20} strokeWidth={2.1}/></div>
      <div><p className="brand-name">MOTOR<span>IQ</span></p><p className="brand-caption">Condition monitoring</p></div>
    </div>
    <div className="nav-label">WORKSPACE</div>
    <nav className="side-nav" aria-label="Main navigation">
      {navigation.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item${isActive ? ' nav-item-active' : ''}`}>
        <Icon size={18} strokeWidth={1.8}/><span>{label}</span>{label === 'Anomaly Detection' && <span className="nav-dot"/>}
      </NavLink>)}
    </nav>
    <div className="sidebar-bottom"><span className="online-indicator"/><span>Dataset mode</span><span className="sidebar-version">Phase 5B</span></div>
  </aside>
}
