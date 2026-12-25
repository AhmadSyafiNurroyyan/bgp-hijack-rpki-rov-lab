import {
  ControlStateSchema,
  HistoryEnvelopeSchema,
  LabStatusSchema,
  OperationSchema,
  ResultEnvelopeSchema,
  TopologySchema,
  type Operation,
  type OperationRequest,
} from '../types/api'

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
      },
    })
  } catch {
    throw new ApiError('Backend belum terhubung. Jalankan API lokal di 127.0.0.1:8000.')
  }

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail =
      typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string'
        ? body.detail
        : `Permintaan gagal (HTTP ${response.status}).`
    throw new ApiError(detail, response.status)
  }
  return body
}

export const api = {
  async health() {
    const response = await requestJson('/api/health')
    if (
      typeof response !== 'object' ||
      response === null ||
      !('available' in response) ||
      response.available !== true
    ) {
      throw new ApiError('Backend mengirim respons health yang tidak valid.')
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
      throw new ApiError('Backend mengirim status operasi yang tidak valid.')
    }
    return response.operation === null ? null : OperationSchema.parse(response.operation)
  },
}
