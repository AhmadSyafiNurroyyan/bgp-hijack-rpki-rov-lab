import { useState } from 'react'
import { AlertTriangle, Box, CircleStop, Play, Trash2 } from 'lucide-react'
import { useDashboard } from '../../app/DashboardContext'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { PageIntro } from '../../components/ui/PageIntro'
import { Panel } from '../../components/ui/Panel'
import { StateMessage } from '../../components/ui/StateMessage'
import { StatusPill } from '../../components/ui/StatusPill'
import type { OperationRequest } from '../../types/api'

type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  action: OperationRequest
}

const COMPONENTS = [
  { key: 'rov', title: 'Kebijakan ROV', detail: 'Menukar route-map inbound FRR untuk menerima atau menolak route RPKI-invalid.' },
  { key: 'hijack', title: 'Pengumuman hijack', detail: 'Mengaktifkan atau menarik pengumuman 203.0.113.0/25 dari router-hijacker.' },
  { key: 'dns64', title: 'DNS64', detail: 'Mengubah module-config Unbound lalu menjalankan ulang resolver.' },
  { key: 'nat64', title: 'NAT64', detail: 'Menghentikan atau menjalankan Tayga; interface TUN tetap ada saat Tayga berhenti.' },
] as const

export function LabControlPage() {
  const { backendConnected, status, controlState, operation, runOperation } = useDashboard()
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const isBusy = operation?.status === 'queued' || operation?.status === 'running'
  const labRunning = status.value?.state === 'running'
  const labExists = status.value?.state === 'running' || status.value?.state === 'partial' || status.value?.state === 'stopped'
  const routinatorState = status.value?.nodes.find((node) => node.id === 'rpki-server')?.state

  async function submit(action: OperationRequest) {
    setConfirmation(null)
    await runOperation(action)
  }

  const canRunLifecycle = backendConnected && !isBusy
  const canChangeFeature = backendConnected && labRunning && !isBusy

  return (
    <div className="page-stack">
      <PageIntro
        title="Lab Control"
        description="Kelola lifecycle Containerlab dan ubah kondisi eksperimen tanpa mengetik command."
      />

      <div className="control-state-bar">
        <div>
          <span className="eyebrow">STATUS HOST</span>
          <div className="control-state-bar__main">
            <StatusPill value={status.value?.state || 'unavailable'} />
            <span>{status.value ? `${status.value.nodes.filter((node) => node.state === 'running').length}/${status.value.nodes.length} container berjalan` : 'Runtime belum terbaca'}</span>
          </div>
        </div>
        {isBusy ? (
          <div className="operation-inline"><StatusPill value={operation.status} /><span>{operation.action}{operation.scenario_id ? ` · ${operation.scenario_id}` : ''}</span></div>
        ) : (
          <p className="source-note">Aksi dijalankan backend lokal yang terhubung ke Docker/Containerlab.</p>
        )}
      </div>

      {!backendConnected && (
        <StateMessage
          kind="unavailable"
          title="Kontrol menunggu backend lokal"
          detail="Jalankan service API pada host Linux/WSL2 yang memiliki Docker dan Containerlab. Semua tombol operasi dinonaktifkan sampai API tersedia."
        />
      )}
      {status.error && backendConnected && (
        <StateMessage kind="error" title="Status lab gagal dibaca" detail={status.error} />
      )}

      <Panel title="Lifecycle lab" eyebrow="BUILD · DEPLOY · TEARDOWN">
        <div className="lifecycle-actions">
          <article className="action-row">
            <span className="action-row__icon"><Box size={18} aria-hidden="true" /></span>
            <div><h3>Build image</h3><p>Menjalankan <code>make build</code> untuk membuat image lab-tools.</p></div>
            <button type="button" className="button button--primary" disabled={!canRunLifecycle} onClick={() => void submit({ action: 'build' })}>
              <Box size={16} aria-hidden="true" /> Build
            </button>
          </article>
          <article className="action-row">
            <span className="action-row__icon"><Play size={18} aria-hidden="true" /></span>
            <div><h3>Deploy lab</h3><p>Menjalankan <code>make up</code>: build image, lalu deploy topology.</p></div>
            <button type="button" className="button button--primary" disabled={!canRunLifecycle || labRunning} onClick={() => void submit({ action: 'up' })}>
              <Play size={16} aria-hidden="true" /> Up
            </button>
          </article>
          <article className="action-row">
            <span className="action-row__icon action-row__icon--danger"><CircleStop size={18} aria-hidden="true" /></span>
            <div><h3>Destroy lab</h3><p>Menghentikan topology dan menghapus resource Containerlab yang dibuat.</p></div>
            <button
              type="button"
              className="button button--danger-outline"
              disabled={!canRunLifecycle || !labExists}
              onClick={() => setConfirmation({
                title: 'Destroy lab?',
                description: 'Containerlab akan menghentikan node dan menghapus resource topology. Hasil eksperimen yang tersimpan tidak dihapus.',
                confirmLabel: 'Destroy lab',
                action: { action: 'down' },
              })}
            ><CircleStop size={16} aria-hidden="true" /> Down</button>
          </article>
          <article className="action-row">
            <span className="action-row__icon"><Trash2 size={18} aria-hidden="true" /></span>
            <div><h3>Clean local output</h3><p>Menghapus <code>results/history</code>, cache pytest, dan <code>__pycache__</code>; mempertahankan <code>results/latest.json</code>.</p></div>
            <button
              type="button"
              className="button button--quiet"
              disabled={!canRunLifecycle}
              onClick={() => setConfirmation({
                title: 'Clean local output?',
                description: 'Aksi ini menghapus results/history, .pytest_cache, dan direktori __pycache__. File results/latest.json dipertahankan. Container lab tidak dihentikan.',
                confirmLabel: 'Clean output',
                action: { action: 'clean' },
              })}
            ><Trash2 size={16} aria-hidden="true" /> Clean</button>
          </article>
        </div>
      </Panel>

      <div className="control-grid">
        <Panel title="Kondisi eksperimen" eyebrow="STATE CONTROL">
          {!labRunning && (
            <StateMessage
              kind="unavailable"
              compact
              title="Lab harus berjalan untuk mengubah state"
              detail="Deploy lab terlebih dahulu. Kondisi hanya tercatat setelah operasi dikonfirmasi backend."
            />
          )}
          <div className="feature-toggle-list">
            {COMPONENTS.map((component) => {
              const value = controlState.value?.state?.components[component.key]
              return (
                <article key={component.key} className="feature-toggle">
                  <div className="feature-toggle__copy">
                    <div className="feature-toggle__title">
                      <h3>{component.title}</h3>
                      <StatusPill value={value === true ? 'on' : value === false ? 'off' : 'unavailable'} />
                    </div>
                    <p>{component.detail}</p>
                  </div>
                  <div className="feature-toggle__actions">
                    <button
                      type="button"
                      className="button button--quiet button--small"
                      disabled={!canChangeFeature || value === false}
                      onClick={() => void submit({ action: 'toggle', feature: component.key, enabled: false })}
                    >Off</button>
                    <button
                      type="button"
                      className="button button--secondary button--small"
                      disabled={!canChangeFeature || value === true}
                      onClick={() => void submit({ action: 'toggle', feature: component.key, enabled: true })}
                    >On</button>
                  </div>
                </article>
              )
            })}
          </div>
          <p className="footnote"><AlertTriangle size={14} aria-hidden="true" /> ROV adalah policy FRR. Routinator tetap berjalan kecuali diubah terpisah di bawah.</p>
          <p className="source-note">{controlState.value?.state ? `State terakhir dikonfirmasi: ${controlState.value.state.updated_at || 'waktu tidak tersedia'} · ${controlState.value.state.source}` : 'State kontrol belum tercatat oleh API; tidak diasumsikan On atau Off.'}</p>
        </Panel>

        <Panel title="Service Routinator" eyebrow="RTR SERVICE">
          <div className="service-control">
            <div>
              <h3>rpki-server</h3>
              <p>Service Routinator menyediakan VRP melalui koneksi RTR; router-validator yang menerapkan policy ROV.</p>
              <StatusPill value={routinatorState || 'unavailable'} />
            </div>
            <div className="service-control__actions">
              <button
                type="button"
                className="button button--quiet button--small"
                disabled={!backendConnected || !labExists || isBusy || routinatorState === 'exited'}
                onClick={() => void submit({ action: 'routinator-stop' })}
              >Stop service</button>
              <button
                type="button"
                className="button button--secondary button--small"
                disabled={!backendConnected || !labExists || isBusy || routinatorState === 'running'}
                onClick={() => void submit({ action: 'routinator-start' })}
              >Start service</button>
            </div>
          </div>
          <p className="source-note">Mematikan Routinator bukan sama dengan menonaktifkan route-map ROV. Skenario ROV on membutuhkan RTR dan VRP yang tersedia.</p>
        </Panel>
      </div>

      <Panel title="Operasi terakhir" eyebrow="OUTPUT BACKEND">
        {operation ? (
          <div className="operation-detail">
            <div className="operation-detail__header">
              <div><strong>{operation.action}{operation.scenario_id ? ` · ${operation.scenario_id}` : ''}</strong><span>{operation.id}</span></div>
              <StatusPill value={operation.status} />
            </div>
            {operation.error && <StateMessage kind="error" compact title="Operasi gagal" detail={operation.error} />}
            {operation.output ? <pre className="terminal-output">{operation.output}</pre> : <p className="source-note">Backend belum memberikan output.</p>}
            {operation.exit_code !== null && <p className="source-note">Exit code: <code>{operation.exit_code}</code></p>}
          </div>
        ) : (
          <StateMessage kind="empty" title="Belum ada operasi yang dijalankan" detail="Output akan tampil setelah backend menerima aksi." compact />
        )}
      </Panel>

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          busy={isBusy}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => void submit(confirmation.action)}
        />
      )}
    </div>
  )
}
