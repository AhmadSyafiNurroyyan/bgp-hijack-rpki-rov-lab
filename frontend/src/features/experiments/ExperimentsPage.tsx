import { useMemo, useState } from 'react'
import { CircleAlert, FlaskConical, RotateCcw } from 'lucide-react'
import { useDashboard } from '../../app/useDashboard'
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
  { id: 'S0', title: 'Baseline', condition: 'Hijack off · ROV off', rov: false, hijack: false, dns64: true, nat64: true, expected: 'origin', description: 'Confirm that the control client reaches the origin before a hijack is announced.', ipv6: false },
  { id: 'S1', title: 'Hijack · ROV off', condition: 'Hijack on · ROV off', rov: false, hijack: true, dns64: true, nat64: true, expected: 'decoy', description: 'Observe the effect of an unauthorized, more-specific prefix when ROV policy is off.', ipv6: false },
  { id: 'S2', title: 'Hijack · ROV on', condition: 'Hijack on · ROV on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Verify that the validator rejects the RPKI-invalid route and selects the origin path.', ipv6: false },
  { id: 'S3a', title: 'DNS64 off · NAT64 off', condition: 'DNS64 off · NAT64 off', rov: true, hijack: true, dns64: false, nat64: false, expected: 'unresolved', description: 'Check the IPv6-only client when DNS64 cannot synthesize an address.', ipv6: true },
  { id: 'S3b', title: 'DNS64 only', condition: 'DNS64 on · NAT64 off', rov: true, hijack: true, dns64: true, nat64: false, expected: 'timeout', description: 'Check that a synthesized AAAA record does not provide connectivity without the translator.', ipv6: true },
  { id: 'S3c', title: 'DNS64 + NAT64', condition: 'DNS64 on · NAT64 on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Test IPv6-only access to the IPv4 service through the translator.', ipv6: true },
  { id: 'S4a', title: 'Integrated · ROV off', condition: 'IPv6/NAT64 · ROV off', rov: false, hijack: true, dns64: true, nat64: true, expected: 'decoy', description: 'Combine NAT64 access with the hijack while ROV policy is off.', ipv6: true },
  { id: 'S4b', title: 'Integrated · ROV on', condition: 'IPv6/NAT64 · ROV on', rov: true, hijack: true, dns64: true, nat64: true, expected: 'origin', description: 'Compare the IPv6/NAT64 result after ROV policy rejects the invalid route.', ipv6: true },
]

function resultFrom(runs: ExperimentResult[], id: string): { run: ExperimentResult; scenario: ScenarioResult } | null {
  for (const item of runs) {
    const scenario = item.scenarios.find((candidate) => candidate.id === id)
    if (scenario) return { run: item, scenario }
  }
  return null
}

function displayOutcome(value: string | undefined) {
  if (!value) return 'Not recorded'
  if (value === 'origin') return 'Origin server'
  if (value === 'decoy') return 'Decoy server'
  if (value === 'unresolved') return 'Unresolved'
  if (value === 'timeout') return 'Timed out'
  return value
}

function EvidenceValue({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null || value === '') return null
  const content = Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : String(value)
  return <div className="evidence-row"><span>{label}</span><code>{content}</code></div>
}

function EvidencePanel({ scenario }: { scenario: ScenarioResult | null }) {
  if (!scenario) {
    return <StateMessage kind="empty" title="No evidence yet" detail="Run a scenario to collect its actual output." compact />
  }
  const evidence = scenario.evidence
  const hasEvidence = evidence && Object.values(evidence).some((value) => value !== undefined && value !== null && value !== '')
  return (
    <div className="evidence-list">
      {evidence?.validator_rib_25 && <EvidenceValue label="Validator RIB /25" value={evidence.validator_rib_25} />}
      {evidence?.validator_fib_nexthops && <EvidenceValue label="Validator FIB next hops" value={evidence.validator_fib_nexthops} />}
      {evidence?.curl_exit_code !== undefined && <EvidenceValue label="curl exit code" value={evidence.curl_exit_code} />}
      {evidence?.dns64_aaaa && <EvidenceValue label="DNS64 AAAA" value={evidence.dns64_aaaa} />}
      {!hasEvidence && <StateMessage kind="empty" title="No additional evidence was recorded" compact />}
      <div className="assertion-note">
        <CircleAlert size={18} aria-hidden="true" />
        <span>Scenario status comes from the runner. The pytest assertion suite is separate and is <strong>Not verified</strong> for an individual run.</span>
      </div>
    </div>
  )
}

export function ExperimentsPage({ topologyIsStatic }: { topologyIsStatic: boolean }) {
  const { backendConnected, status, controlState, history, latest, operation, runOperation } = useDashboard()
  const [selectedId, setSelectedId] = useState('S0')
  const [resultsView, setResultsView] = useState<'evidence' | 'history'>('evidence')
  const selected = SCENARIOS.find((scenario) => scenario.id === selectedId) || SCENARIOS[0]
  const runs = useMemo(() => {
    const all = [latest.value, ...(history.value || [])].filter((run): run is ExperimentResult => run !== null)
    return [...new Map(all.map((run) => [run.run_id, run])).values()].sort((a, b) => b.run_id.localeCompare(a.run_id))
  }, [latest.value, history.value])
  const prior = resultFrom(runs, selected.id)
  const labRunning = !topologyIsStatic && status.value?.state === 'running'
  const isBusy = operation?.status === 'queued' || operation?.status === 'running'
  const selectedBusy = isBusy && operation?.action === 'scenario' && operation.scenario_id === selected.id
  const isScenarioOperation = operation?.action === 'scenario'

  async function runSelected() {
    await runOperation({ action: 'scenario', scenario_id: selected.id })
  }

  return (
    <section className="experiment-workspace" aria-labelledby="experiments-title">
      <header className="experiment-workspace__header">
        <h2 id="experiments-title">Experiment scenarios</h2>
        <button
          type="button"
          className="button button--secondary"
          disabled={topologyIsStatic || !backendConnected || !labRunning || isBusy}
          title={topologyIsStatic ? 'Live status unavailable; connect the local API to enable lab actions.' : undefined}
          onClick={() => void runOperation({ action: 'reset' })}
        >
          <RotateCcw size={18} aria-hidden="true" /> Reset to baseline
        </button>
      </header>

      {!topologyIsStatic && !backendConnected && <StateMessage kind="unavailable" title="Local API unavailable" detail="Start the local backend to run a scenario." compact />}
      {!topologyIsStatic && status.value && !labRunning && <StateMessage kind="unavailable" title="Lab is not ready" detail="Deploy all topology nodes from Lab Control first." compact />}
      {!topologyIsStatic && status.error && backendConnected && <StateMessage kind="error" title="Could not read lab status" detail={status.error} compact />}
      {isScenarioOperation && !isBusy && (
        <div className="operation-progress" role="status" aria-live="polite">
          <StatusPill value={operation.status} />
          <span>{operation.scenario_id || 'Scenario'} {operation.status}.</span>
          {operation.error && <strong>{operation.error}</strong>}
        </div>
      )}

      <div className="experiment-active-state" aria-label="Current lab state">
        <strong>Current lab state</strong>
        {!topologyIsStatic && controlState.value?.state ? (
          <div className="experiment-active-state__items">
            {([
              ['ROV policy', 'rov'],
              ['Hijack', 'hijack'],
              ['DNS64', 'dns64'],
              ['NAT64 / Tayga', 'nat64'],
            ] as const).map(([label, key]) => {
              const value = controlState.value?.state?.components[key]
              return <div key={key}><span>{label}</span><StatusPill value={value === true ? 'on' : value === false ? 'off' : 'unavailable'} /></div>
            })}
          </div>
        ) : (
          <span className="experiment-active-state__unavailable">Not recorded by the backend.</span>
        )}
      </div>

      <div className="experiments-layout">
        <Panel title="Scenarios" className="scenario-picker">
          <div className="scenario-picker__list" role="listbox" aria-label="Choose an experiment scenario">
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
                  {observed ? <StatusPill value={observed.scenario.status || 'incomplete'} /> : <span className="scenario-choice__empty">Not run</span>}
                </button>
              )
            })}
          </div>
        </Panel>

        <div className="scenario-detail">
          <Panel
            title={`${selected.id} · ${selected.title}`}
            action={(
              <button
                type="button"
                className="button button--primary"
                disabled={topologyIsStatic || !backendConnected || !labRunning || isBusy}
                title={topologyIsStatic ? 'Live status unavailable; connect the local API to enable lab actions.' : undefined}
                onClick={() => void runSelected()}
              >
                <FlaskConical size={18} aria-hidden="true" /> {selectedBusy ? 'Running…' : `Run ${selected.id}`}
              </button>
            )}
          >
            <p className="scenario-purpose">{selected.description}</p>
            <div className="scenario-conditions" aria-label="Scenario configuration">
              <div><span>Hijack announcement</span><strong>{selected.hijack ? 'On' : 'Off'}</strong></div>
              <div><span>ROV policy</span><strong>{selected.rov ? 'On' : 'Off'}</strong></div>
              <div><span>DNS64</span><strong>{selected.dns64 ? 'On' : 'Off'}</strong></div>
              <div><span>NAT64 / Tayga</span><strong>{selected.nat64 ? 'On' : 'Off'}</strong></div>
            </div>
            <div className="result-comparison">
              <div><span>Expected</span><strong>{displayOutcome(selected.expected)}</strong></div>
              <div>
                <span>Observed</span>
                {prior
                  ? <strong>{displayOutcome(prior.scenario.observed_served_by)}</strong>
                  : <strong className="muted-value">Not run</strong>}
              </div>
              {prior && <StatusPill value={prior.scenario.status || 'incomplete'} />}
            </div>
            {prior && <p className="source-note">Recorded in run {prior.run.run_id}.</p>}
          </Panel>
        </div>
      </div>

      <Panel title="Experiment results" className="result-tabs">
        <div className="result-tabs__list" role="group" aria-label="Experiment result view">
          <button
            type="button"
            className="button button--secondary"
            aria-pressed={resultsView === 'evidence'}
            onClick={() => setResultsView('evidence')}
          >
            Evidence
          </button>
          <button
            type="button"
            className="button button--secondary"
            aria-pressed={resultsView === 'history'}
            onClick={() => setResultsView('history')}
          >
            Run history <span>{runs.length}</span>
          </button>
        </div>
        {resultsView === 'evidence' ? (
          <EvidencePanel scenario={prior?.scenario || null} />
        ) : history.error ? (
          <StateMessage kind="error" title="Could not load experiment history" detail={history.error} compact />
        ) : runs.length ? (
          <div className="history-table-wrap">
            <table className="data-table">
              <thead><tr><th>Run ID</th><th>Scope</th><th>Scenarios</th><th>Status</th></tr></thead>
              <tbody>
                {runs.slice(0, 10).map((run) => (
                  <tr key={run.run_id}>
                    <td><code>{run.run_id}</code></td>
                    <td>{run.scope === 'selected' ? `Selected · ${run.selected_scenario || '—'}` : 'Suite'}</td>
                    <td>{run.scenarios.map((scenario) => scenario.id).join(', ') || 'No scenario data'}</td>
                    <td><StatusPill value={run.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <StateMessage kind="empty" title="No experiment history yet" detail="History appears after the runner saves a result." compact />
        )}
      </Panel>
    </section>
  )
}
