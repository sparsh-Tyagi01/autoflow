import { create } from 'zustand'
import { api } from '@/lib/axios'

export interface Agent {
  _id: string
  __v: number
  name: string
  description: string
  systemPrompt: string
  provider: string
  model: string
  temperature: number
  maxTokens: number
  tools: string[]
  memoryEnabled: boolean
  ragEnabled: boolean
  status: 'active' | 'inactive' | 'draft'
  color: string
  createdAt: string
  updatedAt: string
}

interface AgentStore {
  agents: Agent[]
  loading: boolean
  error: string | null
  selectedAgent: Agent | null

  fetchAgents: () => Promise<void>
  createAgent: (data: Partial<Agent>) => Promise<Agent | null>
  updateAgent: (
    id: string,
    data: Partial<Agent>,
    version: number,
  ) => Promise<void>
  deleteAgent: (id: string) => Promise<boolean>
  setSelectedAgent: (agent: Agent | null) => void
}

export const useAgentStore = create<AgentStore>((set) => ({
  agents: [],
  loading: false,
  error: null,
  selectedAgent: null,

  fetchAgents: async () => {
    set({ loading: true, error: null })
    try {
      const response = await api.get('/agents')
      set({ agents: response.data })
    } catch {
      set({ error: 'Failed to load agents.' })
    } finally {
      set({ loading: false })
    }
  },

  createAgent: async (data) => {
    set({ error: null })
    try {
      const response = await api.post('/agents', data)
      set((state) => ({
        agents: [response.data, ...state.agents],
      }))
      return response.data
    } catch {
      set({ error: 'Failed to create agent.' })
      return null
    }
  },

  updateAgent: async (id, data, version) => {
    const response = await api.put(`/agents/${id}`, data, {
      headers: { 'If-Match': `"${version}"` },
    })
    set((state) => ({
      agents: state.agents.map((a) => (a._id === id ? response.data : a)),
      selectedAgent:
        state.selectedAgent?._id === id ? response.data : state.selectedAgent,
    }))
  },

  deleteAgent: async (id) => {
    set({ error: null })
    try {
      await api.delete(`/agents/${id}`)
      set((state) => ({
        selectedAgent:
          state.selectedAgent?._id === id ? null : state.selectedAgent,
        agents: state.agents.filter((a) => a._id !== id),
      }))
      return true
    } catch {
      set({ error: 'Failed to delete agent.' })
      return false
    }
  },

  setSelectedAgent: (agent) => set({ selectedAgent: agent }),
}))
