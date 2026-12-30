export default function PageHeader({ eyebrow = 'MOTOR HEALTH', title, subtitle, action }) {
  return <div className="page-heading">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {action && <div className="heading-action">{action}</div>}
  </div>
}
