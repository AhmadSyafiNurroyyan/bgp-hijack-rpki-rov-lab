import {
  ControlStateSchema,
  CliCatalogSchema,
  HistoryEnvelopeSchema,
  LabStatusSchema,
  OperationSchema,
  ResultEnvelopeSchema,
  SessionSchema,
  TopologySchema,
  type Operation,
  type OperationRequest,
} from '../types/api'

let sessionId: string | null = null

export function setApiSessionId(value: string | null) {
  sessionId = value
}

function prepareSession() {
  const storedSession = window.sessionStorage.getItem('lab-session-id')
  const validStoredSession =
    storedSession && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storedSession)
  const activeSession = validStoredSession ? storedSession : window.crypto.randomUUID()
  if (!validStoredSession) window.sessionStorage.setItem('lab-session-id', activeSession)
  sessionId = activeSession
}

export class ApiError extends Error {
  readonly status: number | undefined

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
        ...(sessionId ? { 'X-Lab-Session': sessionId } : {}),
      },
    })
  } catch {
    throw new ApiError('The local API is unavailable. Start it at 127.0.0.1:8000.')
  }

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail =
      typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string'
        ? body.detail
        : `Request failed (HTTP ${response.status}).`
    throw new ApiError(detail, response.status)
  }
  return body
}

export const api = {
  setSessionId: setApiSessionId,
  prepareSession,
  async createSession() {
    const response = SessionSchema.parse(
      await requestJson('/api/sessions', { method: 'POST', body: JSON.stringify({}) }),
    )
    return response.session_id
  },
  async health() {
    const response = await requestJson('/api/health')
    if (
      typeof response !== 'object' ||
      response === null ||
      !('available' in response) ||
      response.available !== true
    ) {
      throw new ApiError('The backend returned an invalid health response.')
    }
  },
  async status() {
    return LabStatusSchema.parse(await requestJson('/api/lab/status'))
  },
  async topology() {
    return TopologySchema.parse(await requestJson('/api/topology'))
  },
  async latest() {
    return ResultEnvelopeSchema.parse(await requestJson('/api/results/latest'))
  },
  async history() {
    return HistoryEnvelopeSchema.parse(await requestJson('/api/results/history'))
  },
  async controlState() {
    return ControlStateSchema.parse(await requestJson('/api/lab/control-state'))
  },
  async cliCommands(nodeId: string) {
    return CliCatalogSchema.parse(await requestJson(`/api/cli/${encodeURIComponent(nodeId)}/commands`))
  },
  async startOperation(payload: OperationRequest): Promise<Operation> {
    return OperationSchema.parse(
      await requestJson('/api/operations', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    )
  },
  async operation(id: string): Promise<Operation> {
    return OperationSchema.parse(await requestJson(`/api/operations/${encodeURIComponent(id)}`))
  },
  async activeOperation(): Promise<Operation | null> {
    const response = await requestJson('/api/operations/active')
    if (typeof response !== 'object' || response === null || !('operation' in response)) {
      throw new ApiError('The backend returned an invalid operation status.')
    }
    return response.operation === null ? null : OperationSchema.parse(response.operation)
  },
}
