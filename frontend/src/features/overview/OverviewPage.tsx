import { Link } from 'react-router-dom'
import { ArrowRight, Clock3, FlaskConical, Network, RadioTower, RefreshCw, Router, Server, ShieldCheck } from 'lucide-react'
import { useDashboard } from '../../app/DashboardContext'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'

function formatTime(value: string | null | undefined) {
  if (!value) return 'Waktu tidak tersedia'
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('id-ID')
}

export function OverviewPage() {
  const { loading, status, latest, refresh } = useDashboard()
  const peers = status.value?.bgp_peers.peers || []
  const establishedSessions = new Set(
    peers.flatMap((peer) =>
      peer.remote_as !== undefined && peer.remote_as !== null && peer.state.toLowerCase() === 'established'
        ? [`${Math.min(peer.local_as, peer.remote_as)}-${Math.max(peer.local_as, peer.remote_as)}`]
        : [],
    ),
  ).size

  return (
    <div className="page-stack">
      <PageIntro
        title="Overview"
        description="Ringkasan topologi, konektivitas aktual, dan hasil eksperimen terakhir."
        action={
          <button type="button" className="button button--secondary" onClick={() => void refresh()}>
            <RefreshCw size={16} aria-hidden="true" /> Perbarui data
          </button>
        }
      />

      <section className="fact-strip" aria-label="Fakta topologi dari repository">
        <div className="fact-strip__label"><Network size={16} aria-hidden="true" /><span>Fakta topologi</span></div>
        <div><strong>10</strong><span>node</span></div>
        <div><strong>4</strong><span>AS</span></div>
        <div><strong>4</strong><span>sesi eBGP</span></div>
        <div><strong>8</strong><span>skenario</span></div>
        <span className="fact-strip__source">Sumber: topology.clab.yml · scripts/run_experiments.py</span>
      </section>

      <div className="overview-grid">
        <Panel title="Kondisi lab" eyebrow="RUNTIME">
          {loading && !status.value ? (
            <StateMessage kind="loading" title="Memuat status runtime" compact />
          ) : status.error ? (
            <StateMessage kind="unavailable" title="Status runtime tidak tersedia" detail={status.error} compact />
          ) : status.value ? (
            <>
              <div className="runtime-summary">
                <StatusPill value={status.value.state} />
                <span>{status.value.nodes.filter((node) => node.state === 'running').length} dari {status.value.nodes.length} container berjalan</span>
              </div>
              <div className="runtime-details">
                <div className="runtime-detail">
                  <Router size={16} aria-hidden="true" />
                  <span>BGP peers</span>
                  <strong>{status.value.bgp_peers.state === 'unavailable' ? 'Tidak tersedia' : `${establishedSessions} Established`}</strong>
                </div>
                <div className="runtime-detail">
                  <ShieldCheck size={16} aria-hidden="true" />
                  <span>RTR ke Routinator</span>
                  <StatusPill value={status.value.rtr.state} />
                </div>
                <div className="runtime-detail">
                  <Server size={16} aria-hidden="true" />
                  <span>Service Routinator</span>
                  <StatusPill value={status.value.routinator_state} />
                </div>
              </div>
              <p className="source-note">Diperiksa {formatTime(status.value.observed_at)} · Sumber: local API</p>
            </>
          ) : (
            <StateMessage kind="unavailable" title="Status runtime belum tersedia" detail="Hubungkan backend lokal untuk membaca kondisi container dan BGP." compact />
          )}
        </Panel>

        <Panel title="Eksperimen terakhir" eyebrow="HASIL AKTUAL" action={<Link className="text-link" to="/experiments">Buka eksperimen <ArrowRight size={14} /></Link>}>
          {loading && !latest.value ? (
            <StateMessage kind="loading" title="Memeriksa hasil eksperimen" compact />
          ) : latest.error ? (
            <StateMessage kind="empty" title="Belum ada hasil eksperimen" detail={latest.error} compact />
          ) : latest.value ? (
            <>
              <div className="latest-run">
                <div>
                  <span className="latest-run__id"><Clock3 size={15} aria-hidden="true" /> Run {latest.value.run_id}</span>
                  <StatusPill value={latest.value.status} />
                </div>
                <strong>{latest.value.scenarios.length} skenario tercatat</strong>
                <span className="source-note">{latest.value.scope === 'selected' ? 'Eksekusi skenario pilihan' : 'Suite eksperimen'}</span>
              </div>
              {latest.value.scenarios.length > 0 ? (
                <ul className="scenario-outcome-list">
                  {latest.value.scenarios.slice(0, 4).map((scenario) => (
                    <li key={scenario.id}>
                      <code>{scenario.id}</code>
                      <span>{scenario.name || 'Skenario'}</span>
                      <StatusPill value={scenario.status || 'incomplete'} />
                    </li>
                  ))}
                </ul>
              ) : (
                <StateMessage kind="empty" title="Run ini belum mencatat skenario" compact />
              )}
            </>
          ) : (
            <StateMessage kind="empty" title="Belum ada run tersimpan" detail="Hasil muncul setelah eksperimen benar-benar dijalankan." compact />
          )}
        </Panel>
      </div>

      <Panel title="Mulai dari sini" eyebrow="NAVIGASI LAB">
        <div className="shortcut-list">
          <Link to="/lab-control"><span><Server size={18} aria-hidden="true" /><strong>Kelola lifecycle lab</strong><small>Build, deploy, stop, dan cleanup lewat backend lokal.</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
          <Link to="/topology"><span><Network size={18} aria-hidden="true" /><strong>Jelajahi topologi</strong><small>Pilih node untuk melihat detail yang bersumber dari konfigurasi.</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
          <Link to="/experiments"><span><FlaskConical size={18} aria-hidden="true" /><strong>Jalankan eksperimen</strong><small>Pilih satu skenario dan lihat evidence aktualnya.</small></span><ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <p className="footnote"><RadioTower size={14} aria-hidden="true" /> Lab berjalan di Containerlab lokal; dashboard tidak terhubung ke Internet publik.</p>
      </Panel>
    </div>
  )
}

