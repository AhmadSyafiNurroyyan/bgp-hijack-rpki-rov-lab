import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react'
import { api, ApiError } from '../lib/api'
import { DashboardContext, type DashboardValue } from './dashboard-context'
import type {
  Operation,
  OperationRequest,
} from '../types/api'

type DashboardState = Omit<DashboardValue, 'refresh' | 'runOperation' | 'dismissActionError'>
type DashboardAction =
  | { type: 'refresh-complete'; snapshot: Omit<DashboardState, 'operation' | 'actionError'>; activeOperation?: Operation }
  | { type: 'operation'; operation: Operation }
  | { type: 'action-error'; error: string }
  | { type: 'dismiss-error' }

const INITIAL_STATE: DashboardState = {
  backendConnected: false,
  loading: true,
  status: { value: null, error: null },
  topology: { value: null, error: null },
  latest: { value: null, error: null },
  history: { value: null, error: null },
  controlState: { value: null, error: null },
  operation: null,
  actionError: null,
}

function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  if (action.type === 'refresh-complete') {
    return {
      ...state,
      ...action.snapshot,
      ...(action.activeOperation ? { operation: action.activeOperation } : {}),
    }
  }
  if (action.type === 'operation') {
    return { ...state, operation: action.operation, actionError: null }
  }
  if (action.type === 'action-error') return { ...state, actionError: action.error }
  return { ...state, actionError: null }
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The backend returned an unreadable response.'
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(dashboardReducer, INITIAL_STATE)

  const refresh = useCallback(async () => {
    const health = await api.health().then(
      () => true,
      () => false,
    )
    const [statusResult, topologyResult, latestResult, historyResult, controlResult, activeResult] =
      await Promise.allSettled([
        api.status(),
        api.topology(),
        api.latest(),
        api.history(),
        api.controlState(),
        api.activeOperation(),
      ])

    dispatch({
      type: 'refresh-complete',
      snapshot: {
        backendConnected: health,
        loading: false,
        status: statusResult.status === 'fulfilled'
          ? { value: statusResult.value, error: null }
          : { value: null, error: messageOf(statusResult.reason) },
        topology: topologyResult.status === 'fulfilled'
          ? { value: topologyResult.value, error: null }
          : { value: null, error: messageOf(topologyResult.reason) },
        latest: latestResult.status === 'fulfilled'
          ? { value: latestResult.value.result, error: latestResult.value.error }
          : { value: null, error: messageOf(latestResult.reason) },
        history: historyResult.status === 'fulfilled'
          ? { value: historyResult.value.runs, error: historyResult.value.error }
          : { value: null, error: messageOf(historyResult.reason) },
        controlState: controlResult.status === 'fulfilled'
          ? { value: controlResult.value, error: controlResult.value.error }
          : { value: null, error: messageOf(controlResult.reason) },
      },
      activeOperation: activeResult.status === 'fulfilled' ? activeResult.value || undefined : undefined,
    })
  }, [])

  useEffect(() => {
    api.prepareSession()
    void refresh()
    const interval = window.setInterval(() => void refresh(), 10000)
    return () => window.clearInterval(interval)
  }, [refresh])

  const runOperation = useCallback(
    async (request: OperationRequest) => {
      try {
        let current = await api.startOperation(request)
        dispatch({ type: 'operation', operation: current })
        while (current.status === 'queued' || current.status === 'running') {
          await new Promise((resolve) => window.setTimeout(resolve, 900))
          current = await api.operation(current.id)
          dispatch({ type: 'operation', operation: current })
        }
        await refresh()
        return current
      } catch (error) {
        dispatch({ type: 'action-error', error: messageOf(error) })
        await refresh()
        return null
      }
    },
    [refresh],
  )

  const dismissActionError = useCallback(() => dispatch({ type: 'dismiss-error' }), [])
  const value = useMemo<DashboardValue>(
    () => ({
      ...state,
      refresh,
      runOperation,
      dismissActionError,
    }),
    [state, refresh, runOperation, dismissActionError],
  )

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}
