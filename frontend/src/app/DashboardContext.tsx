import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, ApiError } from '../lib/api'
import type {
  ControlState,
  ExperimentResult,
  LabStatus,
  Operation,
  OperationRequest,
  Topology,
} from '../types/api'

type Resource<T> = {
  value: T | null
  error: string | null
}

type DashboardValue = {
  backendConnected: boolean
  loading: boolean
  status: Resource<LabStatus>
  topology: Resource<Topology>
  latest: Resource<ExperimentResult>
  history: Resource<ExperimentResult[]>
  controlState: Resource<ControlState>
  operation: Operation | null
  actionError: string | null
  refresh: () => Promise<void>
  runOperation: (request: OperationRequest) => Promise<Operation | null>
  dismissActionError: () => void
}

const DashboardContext = createContext<DashboardValue | null>(null)

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Backend memberikan respons yang tidak dapat dibaca.'
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [backendConnected, setBackendConnected] = useState(false)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<Resource<LabStatus>>({ value: null, error: null })
  const [topology, setTopology] = useState<Resource<Topology>>({ value: null, error: null })
  const [latest, setLatest] = useState<Resource<ExperimentResult>>({ value: null, error: null })
  const [history, setHistory] = useState<Resource<ExperimentResult[]>>({ value: null, error: null })
  const [controlState, setControlState] = useState<Resource<ControlState>>({ value: null, error: null })
  const [operation, setOperation] = useState<Operation | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const health = await api.health().then(
      () => true,
      () => false,
    )
    setBackendConnected(health)

    const [statusResult, topologyResult, latestResult, historyResult, controlResult, activeResult] =
      await Promise.allSettled([
        api.status(),
        api.topology(),
        api.latest(),
        api.history(),
        api.controlState(),
        api.activeOperation(),
      ])

    setStatus(
      statusResult.status === 'fulfilled'
        ? { value: statusResult.value, error: null }
        : { value: null, error: messageOf(statusResult.reason) },
    )
    setTopology(
      topologyResult.status === 'fulfilled'
        ? { value: topologyResult.value, error: null }
        : { value: null, error: messageOf(topologyResult.reason) },
    )
    setLatest(
      latestResult.status === 'fulfilled'
        ? { value: latestResult.value.result, error: latestResult.value.error }
        : { value: null, error: messageOf(latestResult.reason) },
    )
    setHistory(
      historyResult.status === 'fulfilled'
        ? { value: historyResult.value.runs, error: historyResult.value.error }
        : { value: null, error: messageOf(historyResult.reason) },
    )
    setControlState(
      controlResult.status === 'fulfilled'
        ? { value: controlResult.value, error: controlResult.value.error }
        : { value: null, error: messageOf(controlResult.reason) },
    )
    if (activeResult.status === 'fulfilled' && activeResult.value) {
      setOperation(activeResult.value)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
    const interval = window.setInterval(() => void refresh(), 10000)
    return () => window.clearInterval(interval)
  }, [refresh])

  const runOperation = useCallback(
    async (request: OperationRequest) => {
      setActionError(null)
      try {
        let current = await api.startOperation(request)
        setOperation(current)
        while (current.status === 'queued' || current.status === 'running') {
          await new Promise((resolve) => window.setTimeout(resolve, 900))
          current = await api.operation(current.id)
          setOperation(current)
        }
        await refresh()
        return current
      } catch (error) {
        const message = messageOf(error)
        setActionError(message)
        await refresh()
        return null
      }
    },
    [refresh],
  )

  const value = useMemo<DashboardValue>(
    () => ({
      backendConnected,
      loading,
      status,
      topology,
      latest,
      history,
      controlState,
      operation,
      actionError,
      refresh,
      runOperation,
      dismissActionError: () => setActionError(null),
    }),
    [
      backendConnected,
      loading,
      status,
      topology,
      latest,
      history,
      controlState,
      operation,
      actionError,
      refresh,
      runOperation,
    ],
  )

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}

export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error('useDashboard must be used inside DashboardProvider')
  return context
}
