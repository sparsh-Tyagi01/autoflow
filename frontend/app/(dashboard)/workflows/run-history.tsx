import { useEffect, useState } from 'react'
import { api } from '@/lib/axios'

type Run = {
  _id: string
  state: string
  attempts: number
  version: number
  createdAt: string
  cursor: string
  definition: {
    nodes: {
      id: string
      label: string
      type: string
      config?: Record<string, unknown>
    }[]
  }
  steps: { label: string; durationMs: number; output: string }[]
}

export default function RunHistory({ id }: { id: string }) {
  const [runs, setRuns] = useState<Run[]>([])
  const [selected, setSelected] = useState('')
  const [detail, setDetail] = useState<Run>()
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  const path = '/workflows/' + id + '/runs'
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const result = await api.get<Run[]>(path, { signal })
        const current = selected || result.data[0]?._id
        const run = current
          ? (await api.get<Run>(path + '/' + current, { signal })).data
          : undefined
        if (signal.aborted) return
        setRuns(result.data)
        setDetail(run)
      } catch {
        if (!signal.aborted) setError('Unable to load run history')
      }
      if (!signal.aborted) timer = setTimeout(load, 4000)
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [path, selected, revision])
  async function act(action: string) {
    if (!detail) return
    try {
      await api.post(path + '/' + detail._id, {
        action,
        attempts: detail.attempts,
      })
      setError('')
    } catch {
      setError('The run changed or the action failed. Check its latest state.')
    }
    refresh((value) => value + 1)
  }
  return (
    <section className="mt-5 space-y-3 border-t pt-4 text-sm">
      {error && <p role="alert">{error}</p>}
      {!detail ? (
        <p>No runs yet</p>
      ) : (
        <>
          <select
            aria-label="Run history"
            className="w-full rounded-lg border bg-background p-2"
            value={detail._id}
            onChange={(e) => setSelected(e.target.value)}
          >
            {runs.map((run) => (
              <option key={run._id} value={run._id}>
                {new Date(run.createdAt).toLocaleString()} · v{run.version + 1}{' '}
                · {run.state}
              </option>
            ))}
          </select>
          {detail.steps.map((step, i) => (
            <details key={i}>
              <summary>
                {step.label} · {step.durationMs} ms
              </summary>
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded bg-muted p-3">
                {step.output || 'No output'}
              </pre>
            </details>
          ))}
          {detail.state === 'failed' && (
            <p>
              Failed at{' '}
              {
                detail.definition.nodes.find(
                  (node) => node.id === detail.cursor,
                )?.label
              }
              . Check the connection before retrying.
            </p>
          )}
          {detail.state === 'waiting' && (
            <section className="rounded border p-3">
              <h3>Review before continuing</h3>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap">
                {detail.steps.at(-1)?.output}
              </pre>
              <pre className="whitespace-pre-wrap">
                {JSON.stringify(
                  detail.definition.nodes.find((n) => n.id === detail.cursor)
                    ?.config ?? {},
                  null,
                  2,
                )}
              </pre>
            </section>
          )}
          <div className="flex gap-4 font-medium">
            {detail.state === 'waiting' && (
              <button onClick={() => act('approve')}>
                Approve and continue
              </button>
            )}
            {detail.state === 'failed' && (
              <button onClick={() => act('retry')}>Retry failed step</button>
            )}
            {['waiting', 'running', 'queued'].includes(detail.state) && (
              <button onClick={() => act('cancel')}>Cancel run</button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
