import { Check, CircleAlert, CircleDashed, LoaderCircle } from 'lucide-react'

const LABELS: Record<string, string> = {
  running: 'Running',
  partial: 'Partial',
  stopped: 'Stopped',
  'not-deployed': 'Not deployed',
  unavailable: 'Unavailable',
  connected: 'Connected',
  established: 'Established',
  passed: 'Passed',
  failed: 'Failed',
  incomplete: 'Incomplete',
  succeeded: 'Succeeded',
  queued: 'Queued',
  active: 'Active',
  on: 'On',
  off: 'Off',
  exited: 'Exited',
  'not-found': 'Not found',
  disconnected: 'Disconnected',
  idle: 'Idle',
  unknown: 'Unknown',
}

export function StatusPill({ value }: { value: string | null | undefined }) {
  const status = (value || 'unavailable').toLowerCase()
  const Icon =
    status === 'passed' || status === 'succeeded' || status === 'established' || status === 'connected'
      ? Check
      : status === 'running' || status === 'queued'
        ? LoaderCircle
        : status === 'failed' || status === 'partial' || status === 'incomplete'
          ? CircleAlert
          : CircleDashed
  return (
    <span className={`status-pill status-pill--${status}`}>
      <Icon aria-hidden="true" size={18} className={status === 'running' || status === 'queued' ? 'spin' : ''} />
      {LABELS[status] || value}
    </span>
  )
}
