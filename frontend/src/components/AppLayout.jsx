import { Bell, ChevronDown, Menu } from 'lucide-react'
import Sidebar from './Sidebar.jsx'

export default function AppLayout({ children }) {
  return <div className="app-frame">
    <Sidebar />
    <div className="main-column">
      <header className="topbar">
        <div className="topbar-mobile-brand"><Menu size={18}/><span>MOTOR<span className="brand-accent">IQ</span></span></div>
        <div className="topbar-context"><span className="context-dot"/> Offline dataset workspace <span className="context-divider">/</span> FF180-2386</div>
        <div className="topbar-actions"><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="user-chip"><div className="avatar">OP</div><span>Operator</span><ChevronDown size={14} className="text-muted"/></div></div>
      </header>
      <main className="page-content">{children}</main>
      <footer className="page-footer"><span>MotorIQ Predictive Maintenance</span><span>Dataset demonstration · no live telemetry</span></footer>
    </div>
  </div>
}
