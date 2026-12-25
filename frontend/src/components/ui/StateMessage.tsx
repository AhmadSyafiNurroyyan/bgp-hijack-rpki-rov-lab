import { CircleAlert, LoaderCircle, RadioTower } from 'lucide-react'

export function StateMessage({
  title,
  detail,
  kind = 'empty',
  compact = false,
}: {
  title: string
  detail?: string | null
  kind?: 'empty' | 'error' | 'loading' | 'unavailable'
  compact?: boolean
}) {
  const Icon = kind === 'loading' ? LoaderCircle : kind === 'unavailable' ? RadioTower : CircleAlert
  return (
    <div className={`state-message state-message--${kind}${compact ? ' state-message--compact' : ''}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden="true" size={compact ? 17 : 20} className={kind === 'loading' ? 'spin' : ''} />
      <div>
        <strong>{title}</strong>
        {detail && <p>{detail}</p>}
      </div>
    </div>
  )
}
