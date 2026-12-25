import { useMemo, useState } from 'react'
import { ArrowRight, Check, CircleAlert, FlaskConical, RotateCcw } from 'lucide-react'
import { useDashboard } from '../../app/DashboardContext'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import type { ExperimentResult, ScenarioResult } from '../../types/api'

type ScenarioDefinition = {
  id: string
  title: string
  condition: string
  rov: boolean
  hijack: boolean
  dns64: boolean
  nat64: boolean
  expected: string
  description: string
  ipv6: boolean
}

const SCENARIOS: ScenarioDefinition[] = [
  { id: 'S0', title: 'Baseline', condition: 'Tanpa pengumuman hijack', rov: false, hijack: false, dns64: true, nat64: true, expected: 'origin', description: 'Pastikan trafik kontrol mencapai server origin sebelum hijack.', ipv6: false },
  { id: 'S1', title: 'Hijack · ROV off', condition: 'Hijack aktif · ROV off', rov: false, hijack: true, dns64: true, nat64: true, expected: 'decoy', description: 'Tunjukkan dampak pengumuman /25 yang tidak ditolak.', ipv6: false },
  { id: 'S2', title: 'Hijack · ROV on', condition: 'Hijack aktif · ROV on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Tunjukkan route RPKI-invalid ditolak dan jalur origin dipilih.', ipv6: false },
  { id: 'S3a', title: 'DNS64 off · NAT64 off', condition: 'DNS64 off · NAT64 off', rov: true, hijack: true, dns64: false, nat64: false, expected: 'unresolved', description: 'Kondisi IPv6-only saat alamat sintetis tidak tersedia.', ipv6: true },
  { id: 'S3b', title: 'DNS64 only', condition: 'DNS64 on · NAT64 off', rov: true, hijack: true, dns64: true, nat64: false, expected: 'timeout', description: 'Alamat AAAA sintetis tersedia, tetapi translator tidak berjalan.', ipv6: true },
  { id: 'S3c', title: 'DNS64 + NAT64', condition: 'DNS64 on · NAT64 on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Uji akses IPv6-only ke layanan IPv4 melalui translator.', ipv6: true },
  { id: 'S4a', title: 'Integrated · ROV off', condition: 'IPv6/NAT64 · ROV off', rov: false, hijack: true, dns64: true, nat64: true, expected: 'decoy', description: 'Gabungkan NAT64 dengan kondisi hijack tanpa kebijakan ROV.', ipv6: true },
  { id: 'S4b', title: 'Integrated · ROV on', condition: 'IPv6/NAT64 · ROV on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Bandingkan jalur IPv6/NAT64 setelah policy ROV menolak route invalid.', ipv6: true },
]

function resultFrom(run: ExperimentResult[], id: string): { run: ExperimentResult; scenario: ScenarioResult } | null {
  for (const item of run) {
    const scenario = item.scenarios.find((candidate) => candidate.id === id)
    if (scenario) return { run: item, scenario }
  }
  return null
}

function displayOutcome(value: string | undefined) {
  if (!value) return 'Belum tersedia'
  if (value === 'origin') return 'Server origin'
  if (value === 'decoy') return 'Target decoy'
  if (value === 'unresolved') return 'Tidak ter-resolve'
  if (value === 'timeout') return 'Timeout'
  return value
}

function EvidenceValue({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null || value === '') return null
  const content = Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : String(value)
  return <div className="evidence-row"><span>{label}</span><code>{content}</code></div>
}

function EvidencePanel({ scenario }: { scenario: ScenarioResult | null }) {
  if (!scenario) {
    return <StateMessage kind="empty" title="Evidence belum tersedia" detail="Jalankan skenario untuk mengumpulkan output aktual." compact />
  }
  const evidence = scenario.evidence
  return (
    <div className="evidence-list">
      {evidence?.validator_rib_25 && <EvidenceValue label="Validator RIB /25" value={evidence.validator_rib_25} />}
      {evidence?.validator_fib_nexthops && <EvidenceValue label="Validator FIB next hops" value={evidence.validator_fib_nexthops} />}
      {evidence?.curl_exit_code !== undefined && <EvidenceValue label="curl exit code" value={evidence.curl_exit_code} />}
      {evidence?.dns64_aaaa && <EvidenceValue label="DNS64 AAAA" value={evidence.dns64_aaaa} />}
      {!evidence || Object.keys(evidence).length === 0 ? (
        <StateMessage kind="empty" title="Run ini tidak menyertakan evidence tambahan" compact />
      ) : null}
      {scenario.status && (
        <div className="assertion-note">
          <CircleAlert size={15} aria-hidden="true" />
          <span>Status skenario berasal dari runner. Assertion pytest terpisah: <strong>Not verified</strong> untuk run individual.</span>
        </div>
      )}
    </div>
  )
}

export function ExperimentsPage() {
  const { backendConnected, status, latest, history, operation, runOperation } = useDashboard()
  const [selectedId, setSelectedId] = useState('S0')
  const selected = SCENARIOS.find((scenario) => scenario.id === selectedId) || SCENARIOS[0]
  const runs = useMemo(() => {
    const all = [latest.value, ...(history.value || [])].filter((run): run is ExperimentResult => run !== null)
    return [...new Map(all.map((run) => [run.run_id, run])).values()].sort((a, b) => b.run_id.localeCompare(a.run_id))
  }, [latest.value, history.value])
  const prior = resultFrom(runs, selected.id)
  const labRunning = status.value?.state === 'running'
  const isBusy = operation?.status === 'queued' || operation?.status === 'running'
  const selectedBusy = isBusy && operation?.scenario_id === selected.id

  async function runSelected() {
    await runOperation({ action: 'scenario', scenario_id: selected.id })
  }

  return (
    <div className="page-stack">
      <PageIntro
        title="Experiments"
        description="Pilih satu skenario untuk menyiapkan state, menguji perilaku, dan menyimpan evidence aktual."
        action={(
          <div className="intro-actions">
            <span className="mode-label"><FlaskConical size={15} aria-hidden="true" /> Run per skenario</span>
            <button type="button" className="button button--secondary" disabled={!backendConnected || !labRunning || isBusy} onClick={() => void runOperation({ action: 'reset' })}>
              <RotateCcw size={15} aria-hidden="true" /> Reset to baseline
            </button>
          </div>
        )}
      />

      {!backendConnected && <StateMessage kind="unavailable" title="Eksperimen menunggu backend lokal" detail="Skenario tidak dapat dijalankan sampai API lokal terhubung." />}
      {status.value && !labRunning && <StateMessage kind="unavailable" title="Lab belum siap menjalankan skenario" detail="Deploy seluruh topology terlebih dahulu dari Lab Control." />}
      {status.error && backendConnected && <StateMessage kind="error" title="Status lab gagal dibaca" detail={status.error} />}
      {operation?.action === 'scenario' && (
        <div className="operation-progress" role="status">
          <StatusPill value={operation.status} />
          <span>{operation.status === 'running' ? `Menjalankan ${operation.scenario_id}…` : `${operation.scenario_id} · ${operation.status}`}</span>
          {operation.error && <strong>{operation.error}</strong>}
        </div>
      )}

      <div className="experiments-layout">
        <Panel title="Daftar skenario" eyebrow="8 KONDISI" className="scenario-picker">
          <div className="scenario-picker__list" role="listbox" aria-label="Pilih skenario eksperimen">
            {SCENARIOS.map((scenario) => {
              const observed = resultFrom(runs, scenario.id)
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected.id === scenario.id}
                  key={scenario.id}
                  className={`scenario-choice${selected.id === scenario.id ? ' scenario-choice--selected' : ''}`}
                  onClick={() => setSelectedId(scenario.id)}
                >
                  <span className="scenario-choice__id">{scenario.id}</span>
                  <span className="scenario-choice__copy"><strong>{scenario.title}</strong><small>{scenario.condition}</small></span>
                  {observed ? <StatusPill value={observed.scenario.status || 'incomplete'} /> : <span className="scenario-choice__empty" aria-label="Belum dijalankan">—</span>}
                </button>
              )
            })}
          </div>
          {history.error && <p className="source-note">{history.error}</p>}
        </Panel>

        <div className="scenario-detail">
          <Panel
            title={`${selected.id} · ${selected.title}`}
            eyebrow={selected.ipv6 ? 'CLIENT-V6 · NAT64 PATH' : 'CLIENT-DUALSTACK · IPV4'}
            action={(
              <button type="button" className="button button--primary" disabled={!backendConnected || !labRunning || isBusy} onClick={() => void runSelected()}>
                <FlaskConical size={16} aria-hidden="true" /> {selectedBusy ? 'Menjalankan…' : `Jalankan ${selected.id}`}
              </button>
            )}
          >
            <p className="scenario-purpose">{selected.description}</p>
            <div className="scenario-conditions">
              <div><span>Hijack</span><strong>{selected.hijack ? 'On' : 'Off'}</strong></div>
              <div><span>Policy ROV</span><strong>{selected.rov ? 'On' : 'Off'}</strong></div>
              <div><span>DNS64</span><strong>{selected.dns64 ? 'On' : 'Off'}</strong></div>
              <div><span>NAT64 / Tayga</span><strong>{selected.nat64 ? 'On' : 'Off'}</strong></div>
            </div>
            <div className="result-comparison">
              <div><span>Hasil yang diharapkan</span><strong>{displayOutcome(selected.expected)}</strong></div>
              <ArrowRight size={17} aria-hidden="true" />
              <div>
                <span>Hasil teramati</span>
                {prior ? <strong>{displayOutcome(prior.scenario.observed_served_by)}</strong> : <strong className="muted-value">Belum dijalankan</strong>}
              </div>
              {prior && <StatusPill value={prior.scenario.status || 'incomplete'} />}
            </div>
            {prior && <p className="source-note">Sumber: run {prior.run.run_id} · status skenario dari runner.</p>}
            {!prior && <p className="source-note">Expected adalah kriteria dari desain eksperimen, bukan hasil aktual.</p>}
          </Panel>

          <Panel title="Evidence" eyebrow={prior ? `RUN ${prior.run.run_id}` : 'DATA AKTUAL'}>
            <EvidencePanel scenario={prior?.scenario || null} />
          </Panel>
        </div>
      </div>

      <Panel title="Riwayat run" eyebrow="HASIL TERSIMPAN">
        {history.error ? (
          <StateMessage kind="empty" title="Riwayat belum tersedia" detail={history.error} compact />
        ) : runs.length ? (
          <div className="history-table-wrap">
            <table className="data-table">
              <thead><tr><th>Run ID</th><th>Jenis run</th><th>Skenario</th><th>Status</th></tr></thead>
              <tbody>
                {runs.slice(0, 12).map((run) => (
                  <tr key={run.run_id}>
                    <td><code>{run.run_id}</code></td>
                    <td>{run.scope === 'selected' ? `Pilihan · ${run.selected_scenario || '—'}` : 'Suite'}</td>
                    <td>{run.scenarios.map((scenario) => scenario.id).join(', ') || 'Tidak ada data'}</td>
                    <td><StatusPill value={run.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <StateMessage kind="empty" title="Belum ada riwayat run" detail="Riwayat akan terisi setelah runner menyimpan hasil eksperimen." compact />}
      </Panel>

      {prior && (
        <p className="footnote"><Check size={14} aria-hidden="true" /> Skenario ini tercatat pada run nyata. Lihat tab Evidence untuk output yang benar-benar tersedia.</p>
      )}
    </div>
  )
}
