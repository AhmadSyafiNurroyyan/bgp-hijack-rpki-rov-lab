import type { ReactNode } from 'react'

export function PageIntro({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="page-intro">
      <div>
        <p className="eyebrow">BGP HIJACK · RPKI ROV · NAT64/DNS64</p>
        <h1>{title}</h1>
        <p className="page-intro__description">{description}</p>
      </div>
      {action && <div className="page-intro__action">{action}</div>}
    </div>
  )
}
