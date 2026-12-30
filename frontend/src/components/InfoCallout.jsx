import { Info } from 'lucide-react'

export default function InfoCallout({ children, tone = 'info' }) {
  return <div className={`info-callout callout-${tone}`}><Info size={17}/><p>{children}</p></div>
}
