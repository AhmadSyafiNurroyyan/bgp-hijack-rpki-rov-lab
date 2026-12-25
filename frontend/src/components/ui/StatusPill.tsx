import { Check, CircleAlert, CircleDashed, LoaderCircle } from 'lucide-react'

const LABELS: Record<string, string> = {
  running: 'Berjalan',
  partial: 'Sebagian aktif',
  stopped: 'Berhenti',
  'not-deployed': 'Belum dideploy',
  unavailable: 'Tidak tersedia',
  connected: 'Terhubung',
  established: 'Established',
  passed: 'Lulus',
  failed: 'Gagal',
  incomplete: 'Belum lengkap',
  succeeded: 'Selesai',
  queued: 'Antrean',
  active: 'Aktif',
  on: 'On',
  off: 'Off',
  exited: 'Berhenti',
  'not-found': 'Tidak ditemukan',
  disconnected: 'Terputus',
  idle: 'Idle',
  unknown: 'Tidak diketahui',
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
      <Icon aria-hidden="true" size={14} className={status === 'running' || status === 'queued' ? 'spin' : ''} />
      {LABELS[status] || value}
    </span>
  )
}
