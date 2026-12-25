import { useState } from 'react'
import { Check, Copy, Search } from 'lucide-react'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { GUIDE_SECTIONS } from './guideContent'

export function ImplementationGuidePage() {
  const [selectedId, setSelectedId] = useState(GUIDE_SECTIONS[0].id)
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const selected = GUIDE_SECTIONS.find((section) => section.id === selectedId) || GUIDE_SECTIONS[0]
  const filtered = GUIDE_SECTIONS.filter((section) => `${section.title} ${section.summary} ${section.source}`.toLowerCase().includes(query.toLowerCase()))

  async function copySnippet() {
    if (!selected.code) return
    try {
      await navigator.clipboard.writeText(selected.code)
      setCopied(true)
      setCopyError(null)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
      setCopyError('Clipboard access is unavailable. Select and copy the snippet manually.')
    }
  }

  return (
    <div className="page-stack">
      <PageIntro
        title="Implementation Guide"
      />
      <div className="guide-layout">
        <Panel title="Topics">
          <label className="guide-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search guide topics</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search topics…" />
          </label>
          <nav className="guide-nav" aria-label="Implementation Guide topics">
            {filtered.map((section) => (
              <button
                type="button"
                key={section.id}
                className={`guide-nav__item${section.id === selected.id ? ' guide-nav__item--active' : ''}`}
                onClick={() => { setSelectedId(section.id); setCopied(false); setCopyError(null) }}
              >
                <span>{section.title}</span><small>{section.source.split(' · ')[0]}</small>
              </button>
            ))}
            {!filtered.length && <StateMessage kind="empty" compact title="No matching topics" />}
          </nav>
        </Panel>

        <article className="guide-content">
          <Panel title={selected.title}>
            <p className="guide-summary">{selected.summary}</p>
            <div className="guide-body">
              {selected.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
            <p className="guide-source">Source: <code>{selected.source}</code></p>
            {selected.code && (
              <div className="guide-code">
                <div className="guide-code__header">
                  <span>{selected.codeSource}</span>
                  <button type="button" className="button button--quiet button--small" onClick={() => void copySnippet()}>
                    {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    {copied ? 'Copied' : 'Copy snippet'}
                  </button>
                </div>
                <pre><code>{selected.code}</code></pre>
                {copyError && <p className="copy-error" role="alert">{copyError}</p>}
              </div>
            )}
            {selected.caveat && <div className="guide-caveat"><strong>Scope and caveats</strong><p>{selected.caveat}</p></div>}
          </Panel>
          <div className="guide-disclaimer">
            <strong>Isolated learning environment</strong>
            <span>Repository configurations and address ranges belong to this simulation. Do not apply them directly to a production network.</span>
          </div>
        </article>
      </div>
    </div>
  )
}
