export function Panel({ title, subtitle, action, className = '', children }) {
  return <section className={`panel ${className}`}>
    {(title || action) && <div className="panel-heading"><div>{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}</div>{action}</div>}
    {children}
  </section>
}

export function MetricCard({ label, value, detail, icon: Icon, tone = 'cyan', badge }) {
  return <div className="metric-card">
    <div className="metric-top"><span>{label}</span>{Icon && <div className={`metric-icon tone-${tone}`}><Icon size={17}/></div>}</div>
    <div className="metric-value-row"><strong className="metric-value">{value}</strong>{badge}</div>
    {detail && <div className="metric-detail">{detail}</div>}
  </div>
}
