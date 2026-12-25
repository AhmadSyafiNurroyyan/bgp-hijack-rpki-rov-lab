import { createContext } from 'react'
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

export type DashboardValue = {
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

export const DashboardContext = createContext<DashboardValue | null>(null)
