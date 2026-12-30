import { AlertCircle, LoaderCircle } from 'lucide-react'

export function LoadingState({ label = 'Loading project data' }) {
  return <div className="request-state"><LoaderCircle size={17} className="spin-icon"/><span>{label}…</span></div>
}

export function ErrorState({ message }) {
  return <div className="request-error"><AlertCircle size={16}/><span>{message || 'Request failed.'}</span></div>
}
