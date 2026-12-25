import { z } from 'zod'

export const OperationSchema = z.object({
  id: z.string(),
  action: z.string(),
  scenario_id: z.string().nullable().optional(),
  feature: z.string().nullable().optional(),
  enabled: z.boolean().nullable().optional(),
  status: z.enum(['queued', 'running', 'succeeded', 'failed']),
  created_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  exit_code: z.number().nullable(),
  output: z.string(),
  error: z.string().nullable(),
  node_id: z.string().nullable().optional(),
  command_id: z.string().nullable().optional(),
})

export const SessionSchema = z.object({ session_id: z.string().uuid() })
export const CliCommandSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string(),
  display_command: z.string(),
})
export const CliCatalogSchema = z.object({
  node_id: z.string(),
  commands: z.array(CliCommandSchema),
})

export const LabStatusSchema = z.object({
  available: z.boolean(),
  state: z.enum(['running', 'partial', 'stopped', 'not-deployed', 'unavailable']),
  error: z.string().nullable(),
  observed_at: z.string().nullable().optional(),
  nodes: z.array(z.object({ id: z.string(), state: z.string() })),
  bgp_peers: z.object({
    state: z.string(),
    peers: z.array(
      z.object({
        router: z.string(),
        local_as: z.number(),
        address: z.string(),
        remote_as: z.number().nullable().optional(),
        state: z.string(),
      }),
    ),
    error: z.string().nullable(),
  }),
  rtr: z.object({ state: z.string(), error: z.string().nullable() }),
  routinator_state: z.string().optional(),
})

export const TopologySchema = z.object({
  name: z.string(),
  source: z.string(),
  nodes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      kind: z.string(),
      role: z.string(),
      asn: z.number().nullable(),
      image: z.string().nullable(),
      addresses: z.array(z.object({ address: z.string(), interface: z.string() })),
      interfaces: z.array(z.string()),
      connections: z.array(z.string()),
      runtime_status: z.string(),
    }),
  ),
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      asn: z.number(),
      nodes: z.array(z.string()),
    }),
  ),
  edges: z.array(
    z.object({
      id: z.string(),
      source: z.string(),
      target: z.string(),
      type: z.enum(['ebgp', 'rtr', 'data']),
      label: z.string(),
      addresses: z.array(z.string()),
    }),
  ),
  supporting_services: z.array(z.string()),
})

const ScenarioSchema = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    rov_enabled: z.boolean().optional(),
    expected_served_by: z.string().optional(),
    observed_served_by: z.string().optional(),
    status: z.enum(['passed', 'failed', 'incomplete']).optional(),
    evidence: z
      .object({
        curl_exit_code: z.number().optional(),
        validator_rib_25: z.string().optional(),
        validator_fib_nexthops: z.array(z.string()).optional(),
        dns64_aaaa: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough()

export const ExperimentResultSchema = z
  .object({
    run_id: z.string(),
    lab: z.string(),
    scope: z.string().optional(),
    selected_scenario: z.string().optional(),
    status: z.enum(['passed', 'failed', 'incomplete']),
    scenarios: z.array(ScenarioSchema),
    errors: z.array(z.string()),
  })
  .passthrough()

export const ResultEnvelopeSchema = z.object({
  available: z.boolean(),
  result: ExperimentResultSchema.nullable(),
  error: z.string().nullable(),
})

export const HistoryEnvelopeSchema = z.object({
  available: z.boolean(),
  runs: z.array(ExperimentResultSchema),
  error: z.string().nullable(),
})

export const ControlStateSchema = z.object({
  available: z.boolean(),
  state: z
    .object({
      updated_at: z.string().nullable(),
      source: z.string(),
      last_operation: z.string().nullable(),
      components: z.record(z.string(), z.boolean().nullable()),
    })
    .nullable(),
  error: z.string().nullable(),
})

export type Operation = z.infer<typeof OperationSchema>
export type LabStatus = z.infer<typeof LabStatusSchema>
export type Topology = z.infer<typeof TopologySchema>
export type ExperimentResult = z.infer<typeof ExperimentResultSchema>
export type ScenarioResult = z.infer<typeof ScenarioSchema>
export type ControlState = z.infer<typeof ControlStateSchema>
export type CliCommand = z.infer<typeof CliCommandSchema>
export type CliCatalog = z.infer<typeof CliCatalogSchema>

export type OperationRequest =
  | { action: 'build' | 'up' | 'down' | 'clean' | 'reset' | 'routinator-start' | 'routinator-stop' }
  | { action: 'scenario'; scenario_id: string }
  | { action: 'toggle'; feature: 'rov' | 'hijack' | 'dns64' | 'nat64'; enabled: boolean }
  | { action: 'cli'; node_id: string; command_id: string }
