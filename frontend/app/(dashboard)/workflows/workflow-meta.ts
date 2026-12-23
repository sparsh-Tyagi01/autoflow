import type { Edge, Node } from '@xyflow/react'

export const defaults = {
  trigger: {},
  ai: { prompt: '' },
  condition: { contains: '' },
  transform: { template: '{{input}}' },
  knowledge: { query: '' },
  github: { repo: '' },
  api: { destination: '' },
  email: { from: '', to: '', subject: '' },
  approval: {},
  delay: { duration: 1000 },
}

export type Kind = keyof typeof defaults
export type Config = Record<string, string | number>

export type StepData = {
  label: string
  kind: Kind
  config: Config
  issue?: string
  [key: string]: unknown
}

export type CanvasNode = Node<StepData>

export type FieldMeta = {
  label: string
  placeholder: string
  hint: string
  multiline?: boolean
  inputType?: 'text' | 'number' | 'email'
}

export type StepMeta = {
  name: string
  badge: string
  summary: string
  description: string
  receives: string
  outputs: string
  rule?: string
  accent: string
  border: string
  softBg: string
}

export const STEP_META: Record<Kind, StepMeta> = {
  trigger: {
    name: 'Start',
    badge: 'Trigger',
    summary: 'Starts the workflow',
    description:
      'Every workflow begins here. Choose Manual, Webhook, or Schedule in the top bar.',
    receives: 'Manual click, webhook JSON { "input": "..." }, or cron schedule',
    outputs: 'Initial input string passed to the first step',
    rule: 'Required once per workflow. Connect it to your first task.',
    accent: 'text-violet-600 dark:text-violet-400',
    border: 'border-violet-500/40',
    softBg: 'bg-violet-500/10',
  },
  ai: {
    name: 'AI task',
    badge: 'AI',
    summary: 'Generate or analyze text with an LLM',
    description:
      'Runs a prompt using your connected model provider. The previous step output is included as context.',
    receives: 'Output from the previous step',
    outputs: 'Model response text',
    rule: 'Requires a connected model provider in Settings → Model providers.',
    accent: 'text-blue-600 dark:text-blue-400',
    border: 'border-blue-500/40',
    softBg: 'bg-blue-500/10',
  },
  condition: {
    name: 'Condition',
    badge: 'Branch',
    summary: 'Split into YES / NO paths',
    description:
      'Checks whether the incoming text contains your keyword (case-insensitive) and routes execution down the matching branch.',
    receives: 'Text from the previous step',
    outputs: 'Passes the incoming text unchanged to either YES or NO',
    rule: 'Connect BOTH the green YES handle and amber NO handle.',
    accent: 'text-amber-600 dark:text-amber-400',
    border: 'border-amber-500/40',
    softBg: 'bg-amber-500/10',
  },
  transform: {
    name: 'Format text',
    badge: 'Transform',
    summary: 'Wrap or reshape text with {{input}}',
    description:
      'Builds a new text string from your template. Place {{input}} wherever you want the previous step output inserted.',
    receives: 'Text from the previous step',
    outputs: 'Formatted template text',
    accent: 'text-cyan-600 dark:text-cyan-400',
    border: 'border-cyan-500/40',
    softBg: 'bg-cyan-500/10',
  },
  knowledge: {
    name: 'Knowledge search',
    badge: 'RAG',
    summary: 'Search your shared uploaded docs',
    description:
      'Queries your shared knowledge base (documents not locked to a single agent) and returns the top matching excerpts with sources.',
    receives: 'Optional context (uses your query below)',
    outputs: 'Top matching document excerpts',
    accent: 'text-emerald-600 dark:text-emerald-400',
    border: 'border-emerald-500/40',
    softBg: 'bg-emerald-500/10',
  },
  github: {
    name: 'GitHub repository',
    badge: 'Data',
    summary: 'Fetch public repo metadata',
    description:
      'Loads summary details for a public GitHub repository such as description, stars, forks, and open issues.',
    receives: 'Optional context (uses owner/repo below)',
    outputs: 'Repository summary text',
    accent: 'text-slate-700 dark:text-slate-300',
    border: 'border-slate-500/40',
    softBg: 'bg-slate-500/10',
  },
  approval: {
    name: 'Approval',
    badge: 'Gate',
    summary: 'Pause for human review',
    description:
      'Halts the run in a waiting state until you review and approve (or cancel) it in Run History.',
    receives: 'Output to be reviewed',
    outputs: 'Approved output passed forward unchanged',
    rule: 'Required immediately before HTTP delivery or Send email.',
    accent: 'text-orange-600 dark:text-orange-400',
    border: 'border-orange-500/40',
    softBg: 'bg-orange-500/10',
  },
  api: {
    name: 'HTTP delivery',
    badge: 'Action',
    summary: 'POST output to an approved URL',
    description:
      'Sends the previous step output with an Idempotency-Key header to a server-defined HTTPS destination.',
    receives: 'Approved payload from an Approval step',
    outputs: 'Delivery status / response summary',
    rule: 'Must connect directly from an Approval step. Destination must exist in WORKFLOW_ENDPOINTS.',
    accent: 'text-rose-600 dark:text-rose-400',
    border: 'border-rose-500/40',
    softBg: 'bg-rose-500/10',
  },
  email: {
    name: 'Send email',
    badge: 'Action',
    summary: 'Send output via Resend',
    description:
      'Emails the previous step output using your Resend API key configured in Settings → Model providers.',
    receives: 'Approved message body from an Approval step',
    outputs: 'Email send confirmation',
    rule: 'Must connect directly from an Approval step.',
    accent: 'text-pink-600 dark:text-pink-400',
    border: 'border-pink-500/40',
    softBg: 'bg-pink-500/10',
  },
  delay: {
    name: 'Delay',
    badge: 'Timing',
    summary: 'Wait before the next step',
    description:
      'Pauses execution for a fixed duration (1 to 60,000 ms) before continuing with the same input.',
    receives: 'Output from the previous step',
    outputs: 'Same text after waiting',
    accent: 'text-indigo-600 dark:text-indigo-400',
    border: 'border-indigo-500/40',
    softBg: 'bg-indigo-500/10',
  },
}

export const FIELD_META: Record<string, FieldMeta> = {
  prompt: {
    label: 'Prompt',
    placeholder: 'e.g. Summarize the input into 3 bullet points.',
    hint: 'Clear instruction sent to the AI model.',
    multiline: true,
  },
  contains: {
    label: 'Input contains',
    placeholder: 'e.g. urgent',
    hint: 'Case-insensitive match. Routes to YES if found, otherwise NO.',
  },
  template: {
    label: 'Template',
    placeholder: 'Summary:\n{{input}}',
    hint: 'Use {{input}} to insert the result from the previous step.',
    multiline: true,
  },
  query: {
    label: 'Search query',
    placeholder: 'e.g. refund policy',
    hint: 'Searches your shared (non-agent-specific) uploaded documents.',
  },
  repo: {
    label: 'Owner/repository',
    placeholder: 'e.g. vercel/next.js',
    hint: 'Format: owner/repo for a public GitHub repository.',
  },
  destination: {
    label: 'Approved endpoint name',
    placeholder: 'e.g. crm_webhook',
    hint: 'Key name defined in the server WORKFLOW_ENDPOINTS env var (letters, numbers, _, -).',
  },
  from: {
    label: 'Verified sender',
    placeholder: 'noreply@yourdomain.com',
    hint: 'Must be a sender address verified in your Resend account.',
    inputType: 'email',
  },
  to: {
    label: 'Recipient',
    placeholder: 'team@yourdomain.com',
    hint: 'Destination email address.',
    inputType: 'email',
  },
  subject: {
    label: 'Subject',
    placeholder: 'Workflow summary',
    hint: 'Email subject line.',
  },
  duration: {
    label: 'Milliseconds',
    placeholder: '1000',
    hint: 'Integer between 1 and 60,000 ms (5000 = 5 seconds).',
    inputType: 'number',
  },
}

export const TRIGGER_HINTS: Record<string, string> = {
  '': 'Start manually with "Run now" after activating.',
  webhook:
    'Trigger via POST /api/workflows/:id/webhook with Bearer token, Idempotency-Key UUID, and { "input": "..." }.',
  '0 * * * *': 'Runs automatically every hour on the hour (UTC).',
  '0 9 * * *': 'Runs automatically every day at 09:00 UTC.',
  '0 9 * * 1': 'Runs automatically every Monday at 09:00 UTC.',
}

export const ADDABLE_KINDS: Kind[] = [
  'ai',
  'condition',
  'transform',
  'knowledge',
  'github',
  'approval',
  'api',
  'email',
  'delay',
]

export function stepConfigPreview(kind: Kind, config: Config): string {
  switch (kind) {
    case 'trigger':
      return 'Workflow entry point'
    case 'ai':
      return String(config.prompt || '').trim() || 'Needs a prompt'
    case 'condition':
      return String(config.contains || '').trim()
        ? `Contains "${String(config.contains).trim()}"`
        : 'Needs a match keyword'
    case 'transform':
      return String(config.template || '').trim() || 'Needs a template'
    case 'knowledge':
      return String(config.query || '').trim() || 'Needs a search query'
    case 'github':
      return String(config.repo || '').trim() || 'Needs owner/repo'
    case 'api':
      return String(config.destination || '').trim()
        ? `Endpoint: ${String(config.destination).trim()}`
        : 'Needs endpoint name'
    case 'email':
      return String(config.to || '').trim()
        ? `To: ${String(config.to).trim()}`
        : 'Needs sender, recipient & subject'
    case 'approval':
      return 'Waits for manual approval'
    case 'delay': {
      const ms = Number(config.duration)
      return Number.isInteger(ms) && ms >= 1 && ms <= 60000
        ? `Wait ${ms >= 1000 ? `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)} s` : `${ms} ms`}`
        : '1 – 60,000 ms'
    }
  }
}

export type ValidationIssue = {
  nodeId?: string
  message: string
}

export function validateStepConfig(kind: Kind, config: Config): string | null {
  switch (kind) {
    case 'ai':
      return String(config.prompt ?? '').trim() ? null : 'Enter a prompt.'
    case 'condition':
      return String(config.contains ?? '').trim()
        ? null
        : 'Enter text to check for.'
    case 'transform':
      return String(config.template ?? '').trim() ? null : 'Enter a template.'
    case 'knowledge':
      return String(config.query ?? '').trim() ? null : 'Enter a search query.'
    case 'github':
      return /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/.test(
        String(config.repo ?? '').trim(),
      )
        ? null
        : 'Use format owner/repo.'
    case 'api':
      return /^[a-zA-Z0-9_-]{1,64}$/.test(
        String(config.destination ?? '').trim(),
      )
        ? null
        : 'Enter a valid endpoint name (letters, numbers, _, -).'
    case 'email': {
      const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRe.test(String(config.from ?? '').trim()))
        return 'Enter a valid sender email.'
      if (!emailRe.test(String(config.to ?? '').trim()))
        return 'Enter a valid recipient email.'
      if (!String(config.subject ?? '').trim()) return 'Enter an email subject.'
      return null
    }
    case 'delay': {
      const ms = Number(config.duration)
      return Number.isInteger(ms) && ms >= 1 && ms <= 60000
        ? null
        : 'Duration must be 1–60,000 ms.'
    }
    default:
      return null
  }
}

export function createsCycle(
  edges: Edge[],
  source: string,
  target: string,
): boolean {
  if (source === target) return true
  const adj = new Map<string, string[]>()
  for (const edge of edges) {
    const list = adj.get(edge.source) ?? []
    list.push(edge.target)
    adj.set(edge.source, list)
  }
  const stack = [target]
  const seen = new Set<string>()
  while (stack.length) {
    const current = stack.pop()!
    if (current === source) return true
    if (seen.has(current)) continue
    seen.add(current)
    for (const next of adj.get(current) ?? []) stack.push(next)
  }
  return false
}

export function checkConnection(
  nodes: CanvasNode[],
  edges: Edge[],
  source: string,
  target: string,
  branch?: 'yes' | 'no' | '',
  replaceEdgeId?: string,
): string | null {
  if (source === target) return 'A step cannot connect to itself.'
  const src = nodes.find((n) => n.id === source)
  const dst = nodes.find((n) => n.id === target)
  if (!src || !dst) return 'Select valid start and target steps.'
  if (dst.data.kind === 'trigger') return 'Nothing can connect into the Start step.'
  if (
    (dst.data.kind === 'api' || dst.data.kind === 'email') &&
    src.data.kind !== 'approval'
  ) {
    return `${STEP_META[dst.data.kind].name} must connect directly from an Approval step.`
  }
  const activeEdges = replaceEdgeId
    ? edges.filter((e) => e.id !== replaceEdgeId)
    : edges
  if (createsCycle(activeEdges, source, target)) {
    return 'That connection creates a loop. Workflows must flow forward.'
  }
  const existing = activeEdges.filter((e) => e.source === source)
  if (src.data.kind === 'condition') {
    if (branch && existing.some((e) => e.label === branch)) {
      return `The ${branch.toUpperCase()} branch is already connected. Unlink or replace it first.`
    }
    if (!branch && existing.length >= 2) {
      return 'Both YES and NO branches are already connected.'
    }
  } else if (existing.length > 0) {
    return `"${src.data.label}" already connects to another step. Unlink it first or use a Condition step to branch.`
  }
  return null
}

export function validateGraph(
  nodes: CanvasNode[],
  edges: Edge[],
): { issues: ValidationIssue[]; nodeIssues: Map<string, string> } {
  const issues: ValidationIssue[] = []
  const nodeIssues = new Map<string, string>()
  const flag = (nodeId: string | undefined, message: string) => {
    issues.push({ nodeId, message })
    if (nodeId && !nodeIssues.has(nodeId)) nodeIssues.set(nodeId, message)
  }

  const starts = nodes.filter((n) => n.data.kind === 'trigger')
  if (starts.length !== 1) flag(undefined, 'Workflow must have exactly one Start step.')
  if (nodes.length < 2) flag(starts[0]?.id, 'Add at least one step after Start.')

  for (const node of nodes) {
    const err = validateStepConfig(node.data.kind, node.data.config)
    if (err) flag(node.id, `${node.data.label}: ${err}`)
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const outgoing = new Map<string, Edge[]>()
  for (const edge of edges) {
    const src = byId.get(edge.source)
    const dst = byId.get(edge.target)
    if (!src || !dst) {
      flag(undefined, 'Remove broken connection pointing to a missing step.')
      continue
    }
    if ((dst.data.kind === 'api' || dst.data.kind === 'email') && src.data.kind !== 'approval') {
      flag(dst.id, `${dst.data.label}: Connect directly from an Approval step.`)
    }
    const list = outgoing.get(edge.source) ?? []
    list.push(edge)
    outgoing.set(edge.source, list)
  }

  for (const node of nodes) {
    if (node.data.kind === 'condition') {
      const outs = outgoing.get(node.id) ?? []
      const hasYes = outs.some((e) => e.label === 'yes')
      const hasNo = outs.some((e) => e.label === 'no')
      if (!hasYes || !hasNo) {
        const missing = !hasYes && !hasNo ? 'YES and NO' : !hasYes ? 'YES' : 'NO'
        flag(node.id, `${node.data.label}: Connect the ${missing} branch.`)
      }
    }
  }

  if (starts.length === 1) {
    const visited = new Set<string>()
    const visiting = new Set<string>()
    let hasCycle = false
    const visit = (id: string) => {
      if (visiting.has(id)) {
        hasCycle = true
        return
      }
      if (visited.has(id)) return
      visiting.add(id)
      for (const edge of outgoing.get(id) ?? []) visit(edge.target)
      visiting.delete(id)
      visited.add(id)
    }
    visit(starts[0].id)
    if (hasCycle) flag(undefined, 'Remove loops so steps flow forward.')
    for (const node of nodes) {
      if (node.id !== starts[0].id && !visited.has(node.id)) {
        flag(node.id, `${node.data.label}: Not connected from Start.`)
      }
    }
  }

  return { issues, nodeIssues }
}
