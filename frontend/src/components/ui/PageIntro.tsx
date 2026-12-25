import type { ReactNode } from 'react'

export function PageIntro({
  title,
  action,
}: {
  title: string
  action?: ReactNode
}) {
  return (
    <div className="page-intro">
      <h1>{title}</h1>
      {action && <div className="page-intro__action">{action}</div>}
    </div>
  )
}
