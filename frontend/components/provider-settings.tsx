'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/axios'

export type Connection = { provider: string; model: string }

export default function ProviderSettings() {
  const [saved, setSaved] = useState<Connection[]>([])
  const [provider, setProvider] = useState('gemini')
  const [apiKey, setKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.get('/providers').then(response => setSaved(response.data))
      .catch(() => setMessage('Unable to load connections'))
  }, [])

  async function connect() {
    setBusy(true)
    setMessage('')
    try {
      const response = await api.put('/providers', { provider, apiKey, model: model || undefined })
      if (model || ['tavily', 'resend'].includes(provider)) {
        setSaved(current => [response.data, ...current.filter(item => item.provider !== provider)])
        setKey('')
        setModels([])
        setModel('')
        setMessage('Connection saved')
      } else {
        setModels(response.data.models)
        setModel(response.data.models[0] || '')
        if (!response.data.models.length) setMessage('No available models')
      }
    } catch {
      setMessage('Connection failed. Check the key and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(name: string) {
    setBusy(true)
    try {
      await api.delete('/providers/' + name)
      setSaved(current => current.filter(item => item.provider !== name))
      setMessage('Connection removed')
    } catch {
      setMessage('Could not remove connection')
    } finally {
      setBusy(false)
    }
  }

  return <div className="space-y-5">
    <h2 className="text-xl font-semibold">Model providers</h2>
    <p className="text-sm text-muted-foreground">The most recently saved connection powers default chat. Usage counts toward your provider account.</p>
    {saved.map(item => <div key={item.provider} className="flex justify-between gap-4">
      <span>{item.provider} · {item.model}</span>
      <button disabled={busy} onClick={() => remove(item.provider)}>Remove</button>
    </div>)}
    <fieldset disabled={busy} className="grid gap-4 [&_input]:p-3 [&_select]:p-3 [&_select]:bg-background [&_input]:border [&_select]:border">
      <select aria-label="Provider" value={provider} onChange={e => {
        setProvider(e.target.value)
        setKey('')
        setModels([])
        setModel('')
      }}>
        {['gemini', 'openai', 'anthropic', 'groq', 'openrouter', 'tavily', 'resend'].map(name => <option key={name}>{name}</option>)}
      </select>
      <input type="password" autoComplete="off" placeholder="API key" aria-label="API key" value={apiKey}
        onChange={e => {
          setKey(e.target.value.trim())
          setModels([])
          setModel('')
        }} />
      {models.length > 0 && <select aria-label="Model" value={model} onChange={e => setModel(e.target.value)}>
        {models.map(name => <option key={name}>{name}</option>)}
      </select>}
      <button className="rounded-lg bg-primary p-3 text-primary-foreground disabled:opacity-50"
        disabled={!apiKey} onClick={connect}>{busy ? 'Connecting…' : model || ['tavily', 'resend'].includes(provider) ? 'Save connection' : 'Test connection'}</button>
    </fieldset>
    <p role="status">{message}</p>
  </div>
}
