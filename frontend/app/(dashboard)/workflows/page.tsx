'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileSearch,
  GitBranch,
  GitFork,
  Globe,
  Info,
  LayoutGrid,
  Link2,
  Mail,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Workflow as WorkflowIcon,
  X,
} from 'lucide-react'
import { api } from '@/lib/axios'
import RunHistory from './run-history'
import {
  ADDABLE_KINDS,
  FIELD_META,
  STEP_META,
  TRIGGER_HINTS,
  checkConnection,
  defaults,
  stepConfigPreview,
  validateGraph,
  type CanvasNode,
  type Config,
  type Kind,
  type StepData,
} from './workflow-meta'

type Step = {
  id: string
  type: Kind
  label: string
  config: Config
  position: { x: number; y: number }
}

type Flow = {
  _id: string
  name: string
  description: string
  status: string
  nodes: Step[]
  edges: Edge[]
  trigger: { type: string; config?: { cron?: string } }
  __v: number
}

const ICONS: Record<Kind, typeof Play> = {
  trigger: Play,
  ai: Bot,
  condition: GitBranch,
  transform: Sparkles,
  knowledge: FileSearch,
  github: GitFork,
  approval: ShieldCheck,
  api: Globe,
  email: Mail,
  delay: Clock,
}

function styledEdge(edge: Edge): Edge {
  const isYes = edge.label === 'yes'
  const isNo = edge.label === 'no'
  const color = isYes ? '#10b981' : isNo ? '#f59e0b' : 'var(--muted-foreground)'
  return {
    ...edge,
    type: 'smoothstep',
    sourceHandle: isYes ? 'yes' : isNo ? 'no' : edge.sourceHandle ?? undefined,
    markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
    style: { stroke: color, strokeWidth: 2 },
    labelStyle: {
      fontSize: 11,
      fontWeight: 700,
      textTransform: 'uppercase',
      fill: isYes ? '#065f46' : isNo ? '#92400e' : 'var(--foreground)',
    },
    labelBgStyle: {
      fill: isYes ? '#d1fae5' : isNo ? '#fef3c7' : 'var(--card)',
      stroke: color,
      strokeWidth: 1,
    },
    labelBgPadding: [6, 3],
    labelBgBorderRadius: 6,
  }
}

function StepNode({ data, selected }: NodeProps<CanvasNode>) {
  const meta = STEP_META[data.kind]
  const Icon = ICONS[data.kind]
  const preview = stepConfigPreview(data.kind, data.config || {})
  const isCondition = data.kind === 'condition'

  return (
    <div
      className={`group relative w-60 rounded-xl border-2 bg-card text-card-foreground shadow-sm transition-all ${
        selected
          ? 'border-primary ring-2 ring-primary/25 shadow-md'
          : data.issue
            ? 'border-amber-500/80'
            : `${meta.border} hover:border-foreground/40`
      }`}
    >
      {data.kind !== 'trigger' && (
        <Handle
          type="target"
          position={Position.Top}
          title="Drop a connection here (input)"
          className="!-top-2.5 !h-4 !w-4 !rounded-full !border-2 !border-background !bg-muted-foreground transition-transform hover:!scale-125 hover:!bg-primary"
        />
      )}

      <div className={`flex items-center gap-2 rounded-t-[10px] px-3 py-2 ${meta.softBg}`}>
        <Icon className={`h-4 w-4 shrink-0 ${meta.accent}`} />
        <span className={`text-[11px] font-semibold uppercase tracking-wide ${meta.accent}`}>
          {meta.badge}
        </span>
        {data.issue && (
          <span
            title={data.issue}
            className="ml-auto flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
          >
            <AlertTriangle className="h-3 w-3" />
            Check
          </span>
        )}
      </div>

      <div className="space-y-1 px-3 py-2.5">
        <div className="truncate text-sm font-semibold">{data.label || meta.name}</div>
        <div className="line-clamp-2 text-xs text-muted-foreground">{preview}</div>
      </div>

      {isCondition ? (
        <div className="relative flex items-center justify-between border-t px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider">
          <div className="relative flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span>YES</span>
            <Handle
              id="yes"
              type="source"
              position={Position.Bottom}
              title="Drag from here for the YES branch"
              style={{ left: '50%', bottom: -14 }}
              className="!h-4 !w-4 !rounded-full !border-2 !border-background !bg-emerald-500 transition-transform hover:!scale-125"
            />
          </div>
          <div className="relative flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <span>NO</span>
            <Handle
              id="no"
              type="source"
              position={Position.Bottom}
              title="Drag from here for the NO branch"
              style={{ left: '50%', bottom: -14 }}
              className="!h-4 !w-4 !rounded-full !border-2 !border-background !bg-amber-500 transition-transform hover:!scale-125"
            />
          </div>
        </div>
      ) : (
        <Handle
          type="source"
          position={Position.Bottom}
          title="Drag from here to connect to the next step"
          className="!-bottom-2.5 !h-4 !w-4 !rounded-full !border-2 !border-background !bg-primary transition-transform hover:!scale-125"
        />
      )}
    </div>
  )
}

const nodeTypes: NodeTypes = { step: StepNode }

function toCanvasNode(step: Step): CanvasNode {
  return {
    id: step.id,
    type: 'step',
    position: step.position,
    deletable: step.type !== 'trigger',
    data: { label: step.label, kind: step.type, config: step.config || {} },
  }
}

function autoLayout(nodes: CanvasNode[], edges: Edge[]): CanvasNode[] {
  const start = nodes.find((n) => n.data.kind === 'trigger') ?? nodes[0]
  if (!start) return nodes
  const children = new Map<string, string[]>()
  for (const edge of edges) {
    const list = children.get(edge.source) ?? []
    if (!list.includes(edge.target)) list.push(edge.target)
    children.set(edge.source, list)
  }
  const depth = new Map<string, number>([[start.id, 0]])
  const queue = [start.id]
  while (queue.length) {
    const current = queue.shift()!
    const d = depth.get(current) ?? 0
    for (const next of children.get(current) ?? []) {
      const prev = depth.get(next)
      if (prev === undefined || prev < d + 1) {
        depth.set(next, d + 1)
        queue.push(next)
      }
    }
  }
  const maxConnected = Math.max(0, ...depth.values())
  for (const n of nodes) {
    if (!depth.has(n.id)) depth.set(n.id, maxConnected + 1)
  }
  const rows = new Map<number, CanvasNode[]>()
  for (const n of nodes) {
    const r = depth.get(n.id) ?? 0
    const group = rows.get(r) ?? []
    group.push(n)
    rows.set(r, group)
  }
  const positions = new Map<string, { x: number; y: number }>()
  for (const [r, group] of rows) {
    const totalWidth = (group.length - 1) * 290
    group.forEach((n, idx) => {
      positions.set(n.id, { x: 180 + idx * 290 - totalWidth / 2, y: 40 + r * 175 })
    })
  }
  return nodes.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position }))
}

const initial: Step[] = [
  {
    id: 'start',
    type: 'trigger',
    label: 'Start',
    config: {},
    position: { x: 180, y: 40 },
  },
  {
    id: 'task',
    type: 'ai',
    label: 'AI task',
    config: { prompt: '' },
    position: { x: 180, y: 215 },
  },
]

function Editor({ flow, close }: { flow: Flow | null; close: () => void }) {
  const steps = flow?.nodes ?? initial
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(
    steps.map((step, i) =>
      toCanvasNode({
        ...step,
        position: flow?.edges.length
          ? step.position
          : { x: 180, y: 40 + i * 175 },
      }),
    ),
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    (flow?.edges.length
      ? flow.edges
      : steps.slice(1).map((step, i) => ({
          id: crypto.randomUUID(),
          source: steps[i].id,
          target: step.id,
          label: '',
        }))
    ).map(styledEdge),
  )
  const [name, setName] = useState(flow?.name ?? '')
  const [cron, setCron] = useState(
    flow?.trigger.type === 'webhook'
      ? 'webhook'
      : flow?.trigger.type === 'schedule'
        ? (flow.trigger.config?.cron ?? '0 * * * *')
        : '',
  )
  const [selected, select] = useState(steps[1]?.id ?? 'start')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const validation = useMemo(() => validateGraph(nodes, edges), [nodes, edges])

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        selected: n.id === selected,
        data: { ...n.data, issue: validation.nodeIssues.get(n.id) },
      })),
    [nodes, selected, validation.nodeIssues],
  )

  const node = nodes.find((item) => item.id === selected)
  const incoming = edges.filter((edge) => edge.target === selected)
  const outgoing = edges.filter((edge) => edge.source === selected)

  const showNotice = useCallback((text: string) => {
    setError('')
    setNotice(text)
  }, [])

  function change(data: Partial<StepData>) {
    setNodes((current) =>
      current.map((item) =>
        item.id === selected
          ? { ...item, data: { ...item.data, ...data } }
          : item,
      ),
    )
  }

  function append(kind: Kind) {
    const id = crypto.randomUUID()
    const x = node?.position.x ?? 180
    const y = node?.position.y ?? 40
    const isCond = node?.data.kind === 'condition'
    const canAutoConnect =
      node &&
      (outgoing.length === 0 || (isCond && outgoing.length === 1)) &&
      !((kind === 'api' || kind === 'email') && node.data.kind !== 'approval')

    const branchLabel: 'yes' | 'no' | '' = isCond
      ? outgoing.some((edge) => edge.label === 'yes')
        ? 'no'
        : 'yes'
      : ''

    const offsetX = canAutoConnect && isCond ? (branchLabel === 'yes' ? -155 : 155) : outgoing.length * 290
    const newNode = toCanvasNode({
      id,
      type: kind,
      label: STEP_META[kind].name,
      config: { ...defaults[kind] },
      position: { x: x + offsetX, y: y + 175 },
    })

    setNodes((current) => [...current, newNode])
    if (canAutoConnect && node) {
      setEdges((current) =>
        addEdge(
          styledEdge({
            id: crypto.randomUUID(),
            source: selected,
            sourceHandle: branchLabel || undefined,
            target: id,
            label: branchLabel,
          }),
          current,
        ),
      )
      showNotice(
        `Added "${STEP_META[kind].name}" and connected it${branchLabel ? ` to the ${branchLabel.toUpperCase()} branch` : ''}.`,
      )
    } else if ((kind === 'api' || kind === 'email') && node && node.data.kind !== 'approval') {
      showNotice(
        `Added "${STEP_META[kind].name}". Remember: connect an Approval step directly before it.`,
      )
    } else {
      showNotice(`Added "${STEP_META[kind].name}". Drag from a dot or use Connections below to link it.`)
    }
    select(id)
  }

  function linkToTarget(
    sourceId: string,
    targetId: string,
    branch: 'yes' | 'no' | '',
  ) {
    const existingBranchEdge = edges.find(
      (e) => e.source === sourceId && (e.label || '') === branch,
    )
    if (!targetId) {
      if (existingBranchEdge) {
        setEdges((current) => current.filter((e) => e.id !== existingBranchEdge.id))
        showNotice('Connection removed.')
      }
      return
    }
    const problem = checkConnection(
      nodes,
      edges,
      sourceId,
      targetId,
      branch,
      existingBranchEdge?.id,
    )
    if (problem) {
      setNotice('')
      setError(problem)
      return
    }
    setEdges((current) => {
      const cleaned = existingBranchEdge
        ? current.filter((e) => e.id !== existingBranchEdge.id)
        : current
      return addEdge(
        styledEdge({
          id: crypto.randomUUID(),
          source: sourceId,
          sourceHandle: branch || undefined,
          target: targetId,
          label: branch,
        }),
        cleaned,
      )
    })
    const targetLabel = nodes.find((n) => n.id === targetId)?.data.label ?? 'step'
    showNotice(
      `Connected${branch ? ` ${branch.toUpperCase()} branch` : ''} to "${targetLabel}".`,
    )
  }

  function handleConnect(connection: Connection) {
    if (!connection.source || !connection.target) return
    const src = nodes.find((n) => n.id === connection.source)
    let branch: 'yes' | 'no' | '' = ''
    if (src?.data.kind === 'condition') {
      if (connection.sourceHandle === 'yes' || connection.sourceHandle === 'no') {
        branch = connection.sourceHandle
      } else {
        branch = edges.some((e) => e.source === connection.source && e.label === 'yes')
          ? 'no'
          : 'yes'
      }
    }
    linkToTarget(connection.source, connection.target, branch)
  }

  async function save() {
    if (validation.issues.length > 0) {
      setError(validation.issues[0].message)
      if (validation.issues[0].nodeId) select(validation.issues[0].nodeId)
      return
    }
    setBusy(true)
    setError('')
    const body = {
      name: name.trim(),
      trigger:
        cron === 'webhook'
          ? { type: 'webhook' }
          : cron
            ? { type: 'schedule', config: { cron } }
            : { type: 'manual' },
      nodes: nodes.map(({ id, position, data }) => ({
        id,
        position,
        type: data.kind,
        label: data.label.trim() || STEP_META[data.kind].name,
        config: data.config,
      })),
      edges: edges.map(({ id, source, target, label }) => ({
        id,
        source,
        target,
        label: label || '',
      })),
    }
    try {
      if (flow) {
        await api.put('/workflows/' + flow._id, body, {
          headers: { 'If-Match': String(flow.__v) },
        })
      } else {
        await api.post('/workflows', body)
      }
      close()
    } catch (err: unknown) {
      const apiMsg =
        (err as { response?: { data?: { message?: string } } })?.response?.data
          ?.message ?? ''
      setError(
        apiMsg ||
          'Save failed. Check step fields, connections, and both condition branches. Reopen if another edit was saved.',
      )
    } finally {
      setBusy(false)
    }
  }

  const candidateTargets = nodes.filter(
    (n) => n.id !== selected && n.data.kind !== 'trigger',
  )
  const meta = node ? STEP_META[node.data.kind] : null

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b bg-card/60 px-4 py-3">
        <button
          aria-label="Close editor"
          onClick={close}
          className="rounded-lg p-1.5 hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <input
          className="min-w-[10rem] flex-1 rounded-lg border bg-background px-3 py-1.5 text-base font-semibold outline-none focus:ring-2 focus:ring-primary/30"
          aria-label="Workflow name"
          placeholder="Workflow name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          aria-label="Trigger"
          value={cron}
          onChange={(e) => setCron(e.target.value)}
          className="rounded-lg border bg-background px-2.5 py-1.5 text-sm"
          title={TRIGGER_HINTS[cron] ?? ''}
        >
          <option value="">Manual</option>
          <option value="webhook">Webhook</option>
          <option value="0 * * * *">Hourly (UTC)</option>
          <option value="0 9 * * *">Daily · 09:00 UTC</option>
          <option value="0 9 * * 1">Monday · 09:00 UTC</option>
        </select>
        <button
          type="button"
          onClick={() => setNodes((current) => autoLayout(current, edges))}
          className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
          title="Auto-arrange steps top to bottom"
        >
          <LayoutGrid className="h-4 w-4" />
          <span className="hidden sm:inline">Arrange</span>
        </button>
        <button
          disabled={busy || !name.trim()}
          onClick={save}
          className="rounded-lg bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-40"
        >
          {busy ? 'Saving…' : 'Save workflow'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0" />
          {TRIGGER_HINTS[cron] ?? 'Drag from a bottom dot to a top dot, or use the Connections dropdown on the right.'}
        </span>
        <span
          className={`flex items-center gap-1 font-medium ${
            validation.issues.length === 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          {validation.issues.length === 0 ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Ready to save
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5" />
              {validation.issues.length}{' '}
              {validation.issues.length === 1 ? 'item' : 'items'} to fix
            </>
          )}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-600 dark:text-red-400"
        >
          <span>{error}</span>
          <button
            aria-label="Dismiss error"
            onClick={() => setError('')}
            className="rounded p-0.5 hover:bg-red-500/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {!error && notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b bg-primary/5 px-4 py-1.5 text-xs text-foreground/80"
        >
          <span>{notice}</span>
          <button
            aria-label="Dismiss notice"
            onClick={() => setNotice('')}
            className="rounded p-0.5 hover:bg-muted"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(280px,1fr)_48%] lg:grid-cols-[1fr_23rem] lg:grid-rows-1">
        <div className="relative min-h-0">
          <ReactFlow
            fitView
            fitViewOptions={{ padding: 0.25 }}
            nodes={displayNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            connectionRadius={28}
            snapToGrid
            snapGrid={[16, 16]}
            deleteKeyCode={['Backspace', 'Delete']}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, item) => select(item.id)}
            onConnect={handleConnect}
          >
            <Background gap={24} size={1} />
            <Controls />
          </ReactFlow>
          <div className="pointer-events-none absolute bottom-3 left-14 hidden rounded-lg border bg-card/90 px-2.5 py-1 text-[11px] text-muted-foreground shadow-sm backdrop-blur sm:block">
            Tip: Drag from a bottom dot to a top dot to connect · Click a line &amp; press Delete to remove
          </div>
        </div>

        <aside className="space-y-5 overflow-auto border-t bg-card p-4 text-sm lg:border-l lg:border-t-0">
          {node && meta && (
            <section className="space-y-3">
              <div className={`rounded-xl border p-3 ${meta.border} ${meta.softBg}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {(() => {
                      const Icon = ICONS[node.data.kind]
                      return <Icon className={`h-4 w-4 ${meta.accent}`} />
                    })()}
                    <h2 className="font-semibold">{meta.name}</h2>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${meta.accent}`}>
                    {meta.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-foreground/80">{meta.description}</p>
                <dl className="mt-2 space-y-1 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
                  <div>
                    <dt className="inline font-semibold text-foreground/80">In: </dt>
                    <dd className="inline">{meta.receives}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-foreground/80">Out: </dt>
                    <dd className="inline">{meta.outputs}</dd>
                  </div>
                  {meta.rule && (
                    <div className="font-medium text-amber-700 dark:text-amber-300">
                      Rule: {meta.rule}
                    </div>
                  )}
                </dl>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium">Step name</span>
                <input
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                  value={node.data.label}
                  onChange={(e) => change({ label: e.target.value })}
                />
              </label>

              {Object.keys(defaults[node.data.kind] ?? {}).map((key) => {
                const field = FIELD_META[key]
                return (
                  <label className="block space-y-1" key={key}>
                    <span className="text-xs font-medium">{field?.label ?? key}</span>
                    {field?.multiline ? (
                      <textarea
                        className="min-h-24 w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                        placeholder={field.placeholder}
                        value={node.data.config[key] ?? ''}
                        onChange={(e) =>
                          change({
                            config: { ...node.data.config, [key]: e.target.value },
                          })
                        }
                      />
                    ) : (
                      <input
                        type={field?.inputType ?? 'text'}
                        className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm"
                        placeholder={field?.placeholder}
                        value={node.data.config[key] ?? ''}
                        onChange={(e) =>
                          change({
                            config: {
                              ...node.data.config,
                              [key]:
                                key === 'duration'
                                  ? e.target.value === ''
                                    ? ''
                                    : Number(e.target.value)
                                  : e.target.value,
                            },
                          })
                        }
                      />
                    )}
                    {field?.hint && (
                      <span className="block text-[11px] text-muted-foreground">
                        {field.hint}
                      </span>
                    )}
                  </label>
                )
              })}

              <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold">
                  <Link2 className="h-3.5 w-3.5" />
                  Connections
                </h3>

                {node.data.kind !== 'trigger' && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Comes from
                    </div>
                    {incoming.length === 0 ? (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Not connected yet. Link a previous step to this one.
                      </p>
                    ) : (
                      incoming.map((edge) => (
                        <div
                          key={edge.id}
                          className="flex items-center justify-between gap-2 rounded-md border bg-card px-2 py-1 text-xs"
                        >
                          <button
                            type="button"
                            className="truncate text-left hover:underline"
                            onClick={() => select(edge.source)}
                          >
                            {edge.label ? `[${String(edge.label).toUpperCase()}] ` : ''}
                            {nodes.find((n) => n.id === edge.source)?.data.label ??
                              edge.source}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEdges((current) =>
                                current.filter((item) => item.id !== edge.id),
                              )
                            }
                            className="text-muted-foreground hover:text-red-500"
                            title="Unlink"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {node.data.kind === 'condition' ? (
                  (['yes', 'no'] as const).map((branch) => {
                    const edge = outgoing.find((e) => e.label === branch)
                    return (
                      <label key={branch} className="block space-y-1">
                        <span
                          className={`text-[11px] font-semibold uppercase ${
                            branch === 'yes'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {branch} branch goes to
                        </span>
                        <select
                          aria-label={`${branch} branch target`}
                          className="w-full rounded-lg border bg-background px-2 py-1.5 text-xs"
                          value={edge?.target ?? ''}
                          onChange={(e) =>
                            linkToTarget(selected, e.target.value, branch)
                          }
                        >
                          <option value="">— Not connected —</option>
                          {candidateTargets.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.data.label} ({STEP_META[target.data.kind].badge})
                            </option>
                          ))}
                        </select>
                      </label>
                    )
                  })
                ) : (
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Next step
                    </span>
                    <select
                      aria-label="Next step target"
                      className="w-full rounded-lg border bg-background px-2 py-1.5 text-xs"
                      value={outgoing[0]?.target ?? ''}
                      onChange={(e) => linkToTarget(selected, e.target.value, '')}
                    >
                      <option value="">— End workflow here —</option>
                      {candidateTargets.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.data.label} ({STEP_META[target.data.kind].badge})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {node.data.kind !== 'trigger' && (
                <button
                  type="button"
                  className="flex items-center gap-1.5 text-xs font-medium text-red-500 hover:underline"
                  onClick={() => {
                    const fallback =
                      edges.find((edge) => edge.target === selected)?.source ??
                      nodes.find((item) => item.data.kind === 'trigger')?.id ??
                      ''
                    setEdges((current) =>
                      current.filter(
                        (edge) =>
                          edge.target !== selected && edge.source !== selected,
                      ),
                    )
                    setNodes((current) =>
                      current.filter((item) => item.id !== selected),
                    )
                    select(fallback)
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove step
                </button>
              )}
            </section>
          )}

          <section className="space-y-2 border-t pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Add next step
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Click a step to add it and auto-connect it after the selected step.
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {ADDABLE_KINDS.map((k) => {
                const itemMeta = STEP_META[k]
                const Icon = ICONS[k]
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => append(k)}
                    className="flex items-start gap-2.5 rounded-lg border bg-background p-2 text-left transition-colors hover:bg-muted"
                  >
                    <div className={`mt-0.5 rounded-md p-1.5 ${itemMeta.softBg}`}>
                      <Icon className={`h-3.5 w-3.5 ${itemMeta.accent}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold">+ {itemMeta.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {itemMeta.summary}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          {validation.issues.length > 0 && (
            <section className="space-y-1.5 border-t pt-4">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                Checklist ({validation.issues.length})
              </h3>
              <ul className="space-y-1">
                {validation.issues.map((issue, idx) => (
                  <li key={idx}>
                    {issue.nodeId ? (
                      <button
                        type="button"
                        onClick={() => select(issue.nodeId!)}
                        className="text-left text-[11px] text-amber-700 underline-offset-2 hover:underline dark:text-amber-300"
                      >
                        • {issue.message}
                      </button>
                    ) : (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300">
                        • {issue.message}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

export default function WorkflowsPage() {
  const [flows, setFlows] = useState<Flow[]>([])
  const [editing, setEditing] = useState<Flow | null | undefined>()
  const [history, setHistory] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [webhookToken, setWebhookToken] = useState<{ url: string; token: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Flow | null>(null)

  const refresh = useCallback(async () => {
    try {
      setFlows((await api.get('/workflows')).data)
    } catch {
      setMessage('Unable to load workflows')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/workflows', { signal: controller.signal })
      .then((response) => setFlows(response.data))
      .catch(() => {
        if (!controller.signal.aborted) setMessage('Unable to load workflows')
      })
    return () => controller.abort()
  }, [])

  async function act(flow: Flow, action: string) {
    const path = '/workflows/' + flow._id
    setBusy(true)
    setMessage('')
    try {
      if (action === 'rotate') {
        const response = await api.post(path + '/webhook/rotate')
        setWebhookToken({
          url: api.getUri({ url: path + '/webhook' }),
          token: response.data.token,
        })
        setCopied(false)
        return
      }
      if (action === 'run') {
        await api.post(
          path + '/trigger',
          {},
          { headers: { 'Idempotency-Key': crypto.randomUUID() } },
        )
        setHistory(flow._id)
      } else if (action === 'delete') {
        await api.delete(path)
        setPendingDelete(null)
      } else {
        await api.put(path, { status: action })
      }
      await refresh()
    } catch {
      setMessage('Action failed. Check the workflow configuration and retry.')
    } finally {
      setBusy(false)
    }
  }

  if (editing !== undefined) {
    return (
      <Editor
        flow={editing}
        close={() => {
          setEditing(undefined)
          void refresh()
        }}
      />
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 md:p-10">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Workflows</h1>
          <p className="text-sm text-muted-foreground">
            Chain AI tasks, conditions, searches, and approvals into repeatable automations.
          </p>
        </div>
        <button
          onClick={() => setEditing(null)}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          <Plus size={16} />
          New workflow
        </button>
      </header>
      {message && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">
          {message}
        </p>
      )}
      {!flows.length && (
        <div className="rounded-xl border border-dashed bg-card/50 p-10 text-center text-sm text-muted-foreground">
          Create a workflow to automate your first task.
        </div>
      )}
      {flows.map((flow) => (
        <article key={flow._id} className="rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center gap-4">
            <WorkflowIcon className="text-violet-500" />
            <div className="min-w-40 flex-1">
              <h2 className="font-semibold">{flow.name}</h2>
              <p className="text-sm text-muted-foreground">
                {flow.status} · {flow.trigger.type} · {flow.nodes.length} steps
                · v{flow.__v + 1}
              </p>
            </div>
            <fieldset
              disabled={busy}
              className="flex flex-wrap gap-3 text-sm [&_button:hover]:underline"
            >
              <button onClick={() => setEditing(flow)}>Edit</button>
              {flow.trigger.type === 'webhook' && (
                <button onClick={() => act(flow, 'rotate')}>
                  Rotate token
                </button>
              )}
              <button
                onClick={() =>
                  act(flow, flow.status === 'active' ? 'paused' : 'active')
                }
              >
                {flow.status === 'active' ? 'Pause' : 'Activate'}
              </button>
              {flow.status === 'active' && (
                <button onClick={() => act(flow, 'run')}>Run now</button>
              )}
              <button
                onClick={() =>
                  setHistory((current) =>
                    current === flow._id ? '' : flow._id,
                  )
                }
              >
                History
              </button>
              <button
                className="text-red-500"
                onClick={() => setPendingDelete(flow)}
              >
                Delete
              </button>
            </fieldset>
          </div>
          {history === flow._id && <RunHistory id={history} />}
        </article>
      ))}

      {webhookToken && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Webhook bearer token"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-lg space-y-4 rounded-xl border bg-card p-6 shadow-xl">
            <h2 className="text-lg font-semibold">New webhook token</h2>
            <p className="text-sm text-muted-foreground">
              Save this bearer token now. It replaces any previous token and won&apos;t be shown again.
            </p>
            <div className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">Endpoint URL</div>
              <code className="block break-all rounded-lg border bg-muted px-3 py-2 text-xs">
                POST {webhookToken.url}
              </code>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">Bearer token</div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg border bg-muted px-3 py-2 text-xs">
                  {webhookToken.token}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(webhookToken.token)
                    setCopied(true)
                  }}
                  className="flex shrink-0 items-center gap-1 rounded-lg border px-3 py-2 text-xs hover:bg-muted"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setWebhookToken(null)}
                className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete workflow"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6 shadow-xl">
            <h2 className="text-lg font-semibold">Delete workflow?</h2>
            <p className="text-sm text-muted-foreground">
              This will permanently delete <strong>{pendingDelete.name}</strong> and its run history.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-lg border px-4 py-2 text-sm hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => act(pendingDelete, 'delete')}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
