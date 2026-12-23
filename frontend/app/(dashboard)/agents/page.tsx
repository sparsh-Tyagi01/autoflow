'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Bot, Plus, Settings, Trash2, Zap, Brain, X, Check } from 'lucide-react'
import { useAgentStore, Agent } from '@/store/agent-store'

import Link from 'next/link'
import { isAxiosError } from 'axios'
import { api } from '@/lib/axios'
import type { Connection } from '@/components/provider-settings'

const TOOLS_LIST = [
  { id: 'specialists', label: 'Specialist delegation', icon: '🤝' },
  { id: 'web_search', label: 'Tavily web search', icon: '🔎' },
  { id: 'github', label: 'GitHub', icon: '🐙' },
  { id: 'calculator', label: 'Calculator', icon: '🧮' },
]

const COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#a855f7',
  '#d946ef',
  '#ec4899',
  '#f43f5e',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#06b6d4',
  '#3b82f6',
]

export default function AgentsPage() {
  const {
    agents,
    loading,
    fetchAgents,
    createAgent,
    updateAgent,
    deleteAgent,
  } = useAgentStore()
  const [connections, setConnections] = useState<Connection[]>([])
  useEffect(() => {
    api
      .get('/providers')
      .then((response) =>
        setConnections(
          response.data.filter(
            (item: Connection) => !['tavily', 'resend'].includes(item.provider),
          ),
        ),
      )
      .catch(() => setConnections([]))
  }, [])
  const [showCreate, setShowCreate] = useState(false)
  const [editAgent, setEditAgent] = useState<Agent | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Agent | null>(null)
  useEffect(() => {
    if (!showCreate && !pendingDelete) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreate(false)
        setEditAgent(null)
        setPendingDelete(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showCreate, pendingDelete])
  const [form, setForm] = useState({
    name: '',
    description: '',
    systemPrompt: 'You are a helpful AI assistant.',
    provider: connections[0]?.provider || '',
    model: connections[0]?.model || '',
    temperature: 0.7,
    maxTokens: 4096,
    tools: [] as string[],
    memoryEnabled: true,
    ragEnabled: false,
    color: '#6366f1',
  })

  useEffect(() => {
    fetchAgents()
  }, [fetchAgents])

  const resetForm = () => {
    setError('')
    setForm({
      name: '',
      description: '',
      systemPrompt: 'You are a helpful AI assistant.',
      provider: connections[0]?.provider || '',
      model: connections[0]?.model || '',
      temperature: 0.7,
      maxTokens: 4096,
      tools: [],
      memoryEnabled: true,
      ragEnabled: false,
      color: '#6366f1',
    })
  }

  const [history, setHistory] = useState<Agent[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!editAgent) return
    const controller = new AbortController()
    api
      .get(`/agents/${editAgent._id}/versions`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setHistory(data)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load version history.')
      })
    return () => controller.abort()
  }, [editAgent])

  const handleEdit = (agent: Agent, current = agent) => {
    setError('')
    if (!editAgent) setHistory([])
    setEditAgent(current)
    setForm({
      name: agent.name,
      description: agent.description,
      systemPrompt: agent.systemPrompt,
      provider: agent.provider || '',
      model: agent.model,
      temperature: agent.temperature,
      maxTokens: agent.maxTokens,
      tools: agent.tools.filter((name) =>
        TOOLS_LIST.some((tool) => tool.id === name),
      ),
      memoryEnabled: agent.memoryEnabled,
      ragEnabled: agent.ragEnabled,
      color: agent.color,
    })
    setShowCreate(true)
  }

  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      if (editAgent) await updateAgent(editAgent._id, form, editAgent.__v)
      else if (!(await createAgent(form))) throw new Error()
      setEditAgent(null)
      resetForm()
      setShowCreate(false)
    } catch (err) {
      setError(
        isAxiosError(err) && [409, 412].includes(err.response?.status ?? 0)
          ? 'This agent changed elsewhere. Refresh the page before editing again.'
          : 'Could not save the agent. Check the fields and try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  const toggleTool = (toolId: string) => {
    setForm((prev) => ({
      ...prev,
      tools: prev.tools.includes(toolId)
        ? prev.tools.filter((t) => t !== toolId)
        : [...prev.tools, toolId],
    }))
  }

  return (
    <div className="h-full p-6 overflow-auto">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">AI Agents</h1>
            <p className="text-muted-foreground mt-1">
              Create and manage your intelligent AI employees
            </p>
          </div>
          <button
            onClick={() => {
              resetForm()
              setEditAgent(null)
              setShowCreate(true)
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium text-sm hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4" />
            New Agent
          </button>
        </div>

        {/* Agent Grid */}
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="h-8 w-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <Bot className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-medium mb-1">No agents yet</h3>
            <p className="text-muted-foreground text-sm">
              Create your first AI agent to get started
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <AnimatePresence>
              {agents.map((agent, i) => (
                <motion.div
                  key={agent._id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: i * 0.05 }}
                  className="group rounded-2xl border border-border/50 bg-card/50 backdrop-blur-sm p-6 hover:border-violet-500/30 hover:shadow-lg hover:shadow-violet-500/5 transition-all duration-300"
                >
                  <div className="flex items-start justify-between mb-4">
                    <div
                      className="h-12 w-12 rounded-xl flex items-center justify-center text-white text-lg font-bold"
                      style={{ backgroundColor: agent.color }}
                    >
                      <Bot className="h-6 w-6" />
                    </div>
                    <div className="flex gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                      <button
                        aria-label={`Edit ${agent.name}`}
                        onClick={() => handleEdit(agent)}
                        className="p-2 rounded-lg hover:bg-muted transition-colors"
                      >
                        <Settings className="h-4 w-4 text-muted-foreground" />
                      </button>
                      <button
                        aria-label={`Delete ${agent.name}`}
                        onClick={() => setPendingDelete(agent)}
                        className="p-2 rounded-lg hover:bg-destructive/10 transition-colors"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-lg font-semibold mb-1">{agent.name}</h3>
                  <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                    {agent.description || 'No description'}
                  </p>

                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-violet-500/10 text-violet-500">
                      <Zap className="h-3 w-3" />
                      {agent.model}
                    </span>
                    {agent.memoryEnabled && (
                      <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-500">
                        <Brain className="h-3 w-3" />
                        Memory
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{agent.tools.length} tools</span>
                    <span
                      className={`px-2 py-0.5 rounded-full ${
                        agent.status === 'active'
                          ? 'bg-emerald-500/10 text-emerald-500'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {agent.status}
                    </span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Create/Edit Modal */}
        <AnimatePresence>
          {showCreate && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
              onClick={() => {
                setShowCreate(false)
                setEditAgent(null)
              }}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={editAgent ? 'Edit Agent' : 'Create Agent'}
                initial={{ scale: 0.95, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 20 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl max-h-[85vh] overflow-auto rounded-2xl border border-border/50 bg-card p-8"
              >
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-2xl font-bold">
                    {editAgent ? 'Edit Agent' : 'Create Agent'}
                  </h2>
                  <button
                    aria-label="Close modal"
                    onClick={() => {
                      setShowCreate(false)
                      setEditAgent(null)
                    }}
                    className="p-2 rounded-lg hover:bg-muted transition-colors"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="space-y-5">
                  {editAgent && history.length > 0 && (
                    <label className="block text-sm">
                      Load saved settings
                      <select
                        className="block w-full rounded-lg border bg-background p-3"
                        value=""
                        onChange={(e) => {
                          const version = [editAgent, ...history].find(
                            (item) => String(item.__v) === e.target.value,
                          )
                          if (version) handleEdit(version, editAgent)
                        }}
                      >
                        <option value="" disabled>
                          Choose a version to preview
                        </option>
                        {[editAgent, ...history].map((item) => (
                          <option key={item.__v} value={item.__v}>
                            Version {item.__v + 1} · {item.name} ·{' '}
                            {new Date(item.updatedAt).toLocaleString()}
                          </option>
                        ))}
                      </select>
                      Save changes to apply the loaded settings as a new
                      version.
                    </label>
                  )}
                  {!connections.length && (
                    <Link className="underline" href="/settings">
                      Connect a model in Settings → Model providers
                    </Link>
                  )}
                  {/* Name */}
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Name
                    </label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) =>
                        setForm({ ...form, name: e.target.value })
                      }
                      placeholder="e.g., Research Assistant"
                      className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Description
                    </label>
                    <input
                      type="text"
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                      placeholder="What does this agent do?"
                      className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                    />
                  </div>

                  {/* System Prompt */}
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      System Prompt
                    </label>
                    <textarea
                      value={form.systemPrompt}
                      onChange={(e) =>
                        setForm({ ...form, systemPrompt: e.target.value })
                      }
                      rows={4}
                      className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                    />
                  </div>

                  {/* Model */}
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Model
                    </label>
                    <select
                      value={form.provider + ':' + form.model}
                      onChange={(e) => {
                        const connection = connections.find(
                          (item) =>
                            item.provider + ':' + item.model === e.target.value,
                        )
                        if (connection) setForm({ ...form, ...connection })
                      }}
                      className="w-full rounded-lg border bg-background p-3"
                    >
                      <option disabled value=":">
                        Connect a model in Settings
                      </option>
                      {form.provider &&
                        !connections.some(
                          (item) =>
                            item.provider === form.provider &&
                            item.model === form.model,
                        ) && (
                          <option value={form.provider + ':' + form.model}>
                            {form.provider} · {form.model} (saved)
                          </option>
                        )}
                      {connections.map((item) => (
                        <option
                          key={item.provider}
                          value={item.provider + ':' + item.model}
                        >
                          {item.provider} · {item.model}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Temperature */}
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Temperature: {form.temperature}
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.1"
                      value={form.temperature}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          temperature: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500"
                    />
                  </div>

                  <label className="block text-sm font-medium">
                    Maximum output tokens
                    <input
                      type="number"
                      min={1}
                      max={32768}
                      value={form.maxTokens || ''}
                      onChange={(e) =>
                        setForm({ ...form, maxTokens: Number(e.target.value) })
                      }
                      className="block w-full rounded-lg border bg-background p-3"
                    />
                  </label>
                  {/* Tools */}
                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Tools
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {TOOLS_LIST.map((tool) => (
                        <button
                          key={tool.id}
                          onClick={() => toggleTool(tool.id)}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm transition-all ${
                            form.tools.includes(tool.id)
                              ? 'border-violet-500 bg-violet-500/10 text-violet-500'
                              : 'border-border hover:border-border/80'
                          }`}
                        >
                          <span>{tool.icon}</span>
                          <span>{tool.label}</span>
                          {form.tools.includes(tool.id) && (
                            <Check className="h-3.5 w-3.5 ml-auto" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Toggles */}
                  <div className="flex gap-4">
                    <button
                      onClick={() =>
                        setForm({ ...form, memoryEnabled: !form.memoryEnabled })
                      }
                      className={`flex-1 flex items-center gap-2 px-4 py-3 rounded-xl border text-sm transition-all ${
                        form.memoryEnabled
                          ? 'border-cyan-500 bg-cyan-500/10 text-cyan-500'
                          : 'border-border'
                      }`}
                    >
                      <Brain className="h-4 w-4" />
                      Memory
                    </button>
                    <button
                      onClick={() =>
                        setForm({ ...form, ragEnabled: !form.ragEnabled })
                      }
                      className={`flex-1 flex items-center gap-2 px-4 py-3 rounded-xl border text-sm transition-all ${
                        form.ragEnabled
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-500'
                          : 'border-border'
                      }`}
                    >
                      🔍 RAG
                    </button>
                  </div>

                  {/* Color */}
                  <div>
                    <label className="text-sm font-medium mb-2 block">
                      Color
                    </label>
                    <div className="flex gap-2 flex-wrap">
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Select color ${c}`}
                          onClick={() => setForm({ ...form, color: c })}
                          className={`h-8 w-8 rounded-full transition-all ${
                            form.color === c
                              ? 'ring-2 ring-offset-2 ring-offset-background'
                              : ''
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>

                  {error && <p role="alert">{error}</p>}
                  <button
                    disabled={
                      saving ||
                      !form.provider ||
                      !form.name.trim() ||
                      !Number.isInteger(form.maxTokens) ||
                      form.maxTokens < 1 ||
                      form.maxTokens > 32768
                    }
                    onClick={handleSave}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium hover:opacity-90 transition-opacity"
                  >
                    {editAgent ? 'Save Changes' : 'Create Agent'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {pendingDelete && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete agent"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setPendingDelete(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6 shadow-xl"
            >
              <h2 className="text-lg font-semibold">Delete agent?</h2>
              <p className="text-sm text-muted-foreground">
                This will permanently delete <strong>{pendingDelete.name}</strong> and its version history.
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
                  onClick={async () => {
                    await deleteAgent(pendingDelete._id)
                    setPendingDelete(null)
                  }}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm text-white hover:bg-red-700"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
