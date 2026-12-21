import { modelSchema, providerSchema } from './providers'

import { z } from 'zod'
const baseNode = z.object({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(120),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
})
const node = z.discriminatedUnion('type', [
  baseNode.extend({
    type: z.literal('trigger'),
    config: z.strictObject({}).optional(),
  }),
  baseNode.extend({
    type: z.literal('ai'),
    config: z.strictObject({
      prompt: z.string().trim().min(1).max(16000),
      provider: providerSchema.optional(),
      model: modelSchema.optional(),
      temperature: z.number().min(0).max(2).optional(),
      systemPrompt: z.string().max(8000).optional(),
    }),
  }),
  baseNode.extend({
    type: z.literal('condition'),
    config: z.object({ contains: z.string().trim().min(1).max(200) }),
  }),
  baseNode.extend({
    type: z.literal('approval'),
    config: z.object({}).default({}),
  }),
  baseNode.extend({
    type: z.literal('api'),
    config: z.strictObject({
      destination: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    }),
  }),
  baseNode.extend({
    type: z.literal('email'),
    config: z.strictObject({
      from: z.email(),
      to: z.email(),
      subject: z.string().trim().min(1).max(200),
    }),
  }),
  baseNode.extend({
    type: z.literal('github'),
    config: z.object({
      repo: z.string().regex(/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/),
    }),
  }),
  baseNode.extend({
    type: z.literal('knowledge'),
    config: z.object({ query: z.string().trim().min(1).max(1000) }),
  }),
  baseNode.extend({
    type: z.literal('transform'),
    config: z.object({ template: z.string().min(1).max(4000) }),
  }),
  baseNode.extend({
    type: z.literal('delay'),
    config: z.strictObject({
      duration: z.number().int().min(1).max(60000),
    }),
  }),
])

export const createWorkflowSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  nodes: z.array(node).max(20).optional(),
  edges: z
    .array(
      z.object({
        id: z.string().min(1),
        source: z.string(),
        target: z.string(),
        label: z.enum(['yes', 'no', '']).default(''),
      }),
    )
    .max(40)
    .optional(),
  trigger: z
    .discriminatedUnion('type', [
      z.object({ type: z.literal('manual') }),
      z.object({ type: z.literal('webhook') }),
      z.object({
        type: z.literal('schedule'),
        config: z.object({
          cron: z.enum(['0 * * * *', '0 9 * * *', '0 9 * * 1']),
        }),
      }),
    ])
    .optional(),
})
export const updateSchema = createWorkflowSchema.partial().extend({
  status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
})

const graph = createWorkflowSchema.pick({ nodes: true, edges: true }).strip()
export type Step = z.infer<typeof node>

export function compileGraph(input: unknown) {
  const { nodes = [], edges = [] } = graph.parse(input)
  const starts = nodes.filter((step) => step.type === 'trigger')
  if (starts.length !== 1 || nodes.length < 2)
    throw new Error('Connect one trigger to a task')
  const steps = new Map(nodes.map((step) => [step.id, step]))
  if (steps.size !== nodes.length) throw new Error('Duplicate step ID')
  const links = new Map<string, Map<string, string>>()
  // Older linear definitions stored execution order in the node array.
  const paths = edges.length
    ? edges
    : nodes.slice(1).map((step, index) => ({
        source: nodes[index].id,
        target: step.id,
        label: '',
      }))
  for (const { source, target, label } of paths) {
    const step = steps.get(source)
    if (!step || !steps.has(target)) throw new Error('Unknown endpoint')
    const targetType = steps.get(target)?.type
    if (
      (targetType === 'api' || targetType === 'email') &&
      step.type !== 'approval'
    )
      throw new Error(
        'External delivery requires an approval immediately before it',
      )
    if ((step.type === 'condition') !== Boolean(label))
      throw new Error('Invalid branch label')
    const outgoing = links.get(source) ?? new Map<string, string>()
    if (outgoing.has(label)) throw new Error('Duplicate output')
    outgoing.set(label, target)
    links.set(source, outgoing)
  }
  const visited = new Set<string>()
  const visiting = new Set<string>()
  function visit(id: string) {
    if (visiting.has(id)) throw new Error('Cycles are not supported')
    if (visited.has(id)) return
    visiting.add(id)
    const targets = links.get(id)
    if (steps.get(id)?.type === 'condition' && targets?.size !== 2)
      throw new Error('Connect both branches')
    targets?.forEach(visit)
    visiting.delete(id)
    visited.add(id)
  }
  visit(starts[0].id)
  if (visited.size !== steps.size) throw new Error('Disconnected steps')
  return { start: starts[0].id, steps, links }
}

export function nextStep(
  graph: ReturnType<typeof compileGraph>,
  step: Step,
  output: string,
) {
  let label = ''
  if (step.type === 'condition') {
    label = output.toLowerCase().includes(step.config.contains.toLowerCase())
      ? 'yes'
      : 'no'
  }
  return graph.links.get(step.id)?.get(label) ?? ''
}
