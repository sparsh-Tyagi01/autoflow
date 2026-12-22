'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  addEdge,
  useEdgesState,
  useNodesState,
  type Node,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowLeft, Plus, Workflow as WorkflowIcon } from 'lucide-react'
import { api } from '@/lib/axios'
import RunHistory from './run-history'

const defaults = {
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
type Kind = keyof typeof defaults
const names: Record<Kind, string> = {
  trigger: 'Start',
  ai: 'AI task',
  condition: 'Condition',
  transform: 'Format text',
  knowledge: 'Knowledge search',
  github: 'GitHub repository',
  api: 'HTTP delivery',
  email: 'Send email',
  approval: 'Approval',
  delay: 'Delay',
}
const fields: Record<string, string> = {
  prompt: 'Prompt',
  contains: 'Input contains',
  query: 'Search query',
  repo: 'Owner/repository',
  destination: 'Approved endpoint name',
  from: 'Verified sender',
  to: 'Recipient',
  subject: 'Subject',
  duration: 'Milliseconds',
  template: 'Template · {{input}} inserts the previous result',
}
type Config = Record<string, string | number>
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
type CanvasNode = Node<{ label: string; kind: Kind; config: Config }>

function block(step: Step): CanvasNode {
  return {
    id: step.id,
    position: step.position,
    type: step.type === 'trigger' ? 'input' : 'default',
    deletable: step.type !== 'trigger',
    data: { label: step.label, kind: step.type, config: step.config || {} },
    style: {
      borderRadius: 12,
      padding: 14,
      background: 'var(--card)',
      color: 'var(--foreground)',
      border: '1px solid var(--border)',
      width: 184,
    },
  }
}

const initial: Step[] = [
  {
    id: 'start',
    type: 'trigger',
    label: 'Start',
    config: {},
    position: { x: 100, y: 30 },
  },
  {
    id: 'task',
    type: 'ai',
    label: 'AI task',
    config: { prompt: '' },
    position: { x: 100, y: 170 },
  },
]
function Editor({ flow, close }: { flow: Flow | null; close: () => void }) {
  const steps = flow?.nodes ?? initial
  const [nodes, setNodes, onNodesChange] = useNodesState(
    steps.map((step, i) =>
      block({
        ...step,
        position: flow?.edges.length
          ? step.position
          : { x: 100, y: 30 + i * 140 },
      }),
    ),
  )
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    flow?.edges.length
      ? flow.edges
      : steps.slice(1).map((step, i) => ({
          id: crypto.randomUUID(),
          source: steps[i].id,
          target: step.id,
        })),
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
  const node = nodes.find((item) => item.id === selected)
  const outgoing = edges.filter((edge) => edge.source === selected)
  function change(data: Partial<CanvasNode['data']>) {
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
    const x = node?.position.x ?? 80
    const y = node?.position.y ?? 30
    setNodes((current) => [
      ...current,
      block({
        id,
        type: kind,
        label: names[kind],
        config: defaults[kind],
        position: { x: x + outgoing.length * 220, y: y + 140 },
      }),
    ])
    if (
      node &&
      (outgoing.length === 0 ||
        (node.data.kind === 'condition' && outgoing.length === 1))
    ) {
      const label =
        node.data.kind === 'condition'
          ? outgoing.some((edge) => edge.label === 'yes')
            ? 'no'
            : 'yes'
          : ''
      setEdges((current) =>
        addEdge(
          { id: crypto.randomUUID(), source: selected, target: id, label },
          current,
        ),
      )
    }
    select(id)
  }
  async function save() {
    if (!edges.length) return setError('Connect the start node to a task.')
    setBusy(true)
    const body = {
      name,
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
        label: data.label,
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
      if (flow)
        await api.put('/workflows/' + flow._id, body, {
          headers: { 'If-Match': String(flow.__v) },
        })
      else await api.post('/workflows', body)
      close()
    } catch {
      setError(
        'Save failed. Check fields, connected steps and both condition branches. Reopen if another edit was saved.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        <button aria-label="Close editor" onClick={close}>
          <ArrowLeft />
        </button>
        <input
          className="min-w-0 flex-1 text-lg font-semibold"
          aria-label="Workflow name"
          placeholder="Workflow name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          aria-label="Trigger"
          value={cron}
          onChange={(e) => setCron(e.target.value)}
          className="bg-background"
        >
          <option value="">Manual</option>
          <option value="webhook">Webhook</option>
          <option value="0 * * * *">Hourly</option>
          <option value="0 9 * * *">Daily · 09:00 UTC</option>
          <option value="0 9 * * 1">Monday · 09:00 UTC</option>
        </select>
        <button
          disabled={busy || !name.trim()}
          onClick={save}
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-40"
        >
          Save workflow
        </button>
      </div>
      {error && (
        <p role="alert" className="p-3 text-red-500">
          {error}
        </p>
      )}
      <div className="grid min-h-0 flex-1 grid-rows-[1fr_40%] lg:grid-cols-[1fr_18rem] lg:grid-rows-1">
        <ReactFlow
          fitView
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={(_, item) => select(item.id)}
          onConnect={(connection) => {
            const branch =
              nodes.find((item) => item.id === connection.source)?.data.kind ===
              'condition'
            setEdges((current) =>
              addEdge(
                {
                  ...connection,
                  label: branch
                    ? current.some(
                        (e) =>
                          e.source === connection.source && e.label === 'yes',
                      )
                      ? 'no'
                      : 'yes'
                    : '',
                },
                current,
              ),
            )
          }}
        >
          <Background />
          <Controls />
        </ReactFlow>
        <aside className="space-y-4 overflow-auto border-l bg-card p-4 text-sm [&_input]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:p-2">
          <h2 className="font-semibold">Add step</h2>
          <p className="text-xs text-muted-foreground">
            Connect an approval immediately before HTTP or email delivery.
          </p>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(names) as Kind[])
              .filter((k) => k !== 'trigger')
              .map((k) => (
                <button
                  className="rounded-lg border px-2 py-1 hover:bg-muted"
                  key={k}
                  onClick={() => append(k)}
                >
                  + {names[k]}
                </button>
              ))}
          </div>
          {node && (
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-semibold">{names[node.data.kind]}</h3>
              <label>
                Step name
                <input
                  value={node.data.label}
                  onChange={(e) => change({ label: e.target.value })}
                />
              </label>
              {Object.keys(defaults[node.data.kind] ?? {}).map((key) => (
                <label className="block" key={key}>
                  {fields[key]}
                  <textarea
                    className="mt-1 min-h-24 w-full rounded-lg border p-2"
                    value={node.data.config[key] ?? ''}
                    onChange={(e) =>
                      change({
                        config: {
                          ...node.data.config,
                          [key]:
                            key === 'duration'
                              ? Number(e.target.value)
                              : e.target.value,
                        },
                      })
                    }
                  />
                </label>
              ))}
              {outgoing.map((edge) => (
                <div className="flex justify-between gap-2" key={edge.id}>
                  <span>
                    {edge.label} →{' '}
                    {nodes.find((n) => n.id === edge.target)?.data.label}
                  </span>
                  <button
                    onClick={() =>
                      setEdges((current) =>
                        current.filter((item) => item.id !== edge.id),
                      )
                    }
                  >
                    Unlink
                  </button>
                </div>
              ))}
              {node.data.kind !== 'trigger' && (
                <button
                  className="text-red-500"
                  onClick={() => {
                    setEdges((current) =>
                      current.filter(
                        (edge) =>
                          edge.target !== selected && edge.source !== selected,
                      ),
                    )
                    select(edges.find(edge=>edge.target===selected)?.source ??
                      nodes.find(item=>item.data.kind==='trigger')?.id ?? '')
                    setNodes((current) =>
                      current.filter((item) => item.id !== selected),
                    )
                  }}
                >
                  Remove step
                </button>
              )}
            </div>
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
    if (
      action === 'delete' &&
      !confirm('Delete this workflow and its run history?')
    )
      return
    setBusy(true)
    setMessage('')
    try {
      if (action === 'rotate') {
        if (
          !confirm(
            'Replace the webhook token? The previous token will stop working.',
          )
        )
          return
        const response = await api.post(path + '/webhook/rotate')
        window.prompt(
          'Copy the bearer token for ' + api.getUri({ url: path + '/webhook' }),
          response.data.token,
        )
        return
      }
      if (action === 'run') {
        await api.post(
          path + '/trigger',
          {},
          { headers: { 'Idempotency-Key': crypto.randomUUID() } },
        )
        setHistory(flow._id)
      } else if (action === 'delete') await api.delete(path)
      else await api.put(path, { status: action })
      await refresh()
    } catch {
      setMessage('Action failed. Check the workflow configuration and retry.')
    } finally {
      setBusy(false)
    }
  }
  if (editing !== undefined)
    return (
      <Editor
        flow={editing}
        close={() => {
          setEditing(undefined)
          void refresh()
        }}
      />
    )
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-5 md:p-10">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Workflows</h1>
        <button
          onClick={() => setEditing(null)}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground"
        >
          <Plus size={16} />
          New workflow
        </button>
      </header>
      {message && <p role="alert">{message}</p>}
      {!flows.length && (
        <p className="text-muted-foreground">
          Create a workflow to automate your first task.
        </p>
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
                onClick={() => act(flow, 'delete')}
              >
                Delete
              </button>
            </fieldset>
          </div>
          {history === flow._id && <RunHistory id={history} />}
        </article>
      ))}
    </div>
  )
}
