import { useState } from 'react'
import { BookOpenText, Check, Copy, Search } from 'lucide-react'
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
      setCopyError('Clipboard tidak tersedia. Pilih teks snippet dan salin secara manual.')
    }
  }

  return (
    <div className="page-stack">
      <PageIntro
        title="Implementation Guide"
        description="Pelajari dan reproduksi desain lab dari dokumentasi repository, dengan batasan yang jelas."
        action={<span className="mode-label"><BookOpenText size={15} aria-hidden="true" /> Sumber repository</span>}
      />
      <div className="guide-layout">
        <Panel title="Topik" eyebrow="DOKUMENTASI">
          <label className="guide-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Cari topik panduan</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari topik…" />
          </label>
          <nav className="guide-nav" aria-label="Topik Implementation Guide">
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
            {!filtered.length && <StateMessage kind="empty" compact title="Tidak ada topik yang cocok" />}
          </nav>
        </Panel>

        <article className="guide-content">
          <Panel title={selected.title} eyebrow="PANDUAN IMPLEMENTASI">
            <p className="guide-summary">{selected.summary}</p>
            <div className="guide-body">
              {selected.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
            <p className="source-note">Sumber: <code>{selected.source}</code></p>
            {selected.code && (
              <div className="guide-code">
                <div className="guide-code__header">
                  <span>{selected.codeSource}</span>
                  <button type="button" className="button button--quiet button--small" onClick={() => void copySnippet()}>
                    {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                    {copied ? 'Tersalin' : 'Salin snippet'}
                  </button>
                </div>
                <pre><code>{selected.code}</code></pre>
                {copyError && <p className="copy-error" role="alert">{copyError}</p>}
              </div>
            )}
            {selected.caveat && <div className="guide-caveat"><strong>Batasan / catatan</strong><p>{selected.caveat}</p></div>}
          </Panel>
          <div className="guide-disclaimer">
            <strong>Lab edukasi terisolasi</strong>
            <span>Konfigurasi dan alamat di repository adalah untuk simulasi ini. Jangan menerapkannya langsung ke jaringan produksi.</span>
          </div>
        </article>
      </div>
    </div>
  )
}
