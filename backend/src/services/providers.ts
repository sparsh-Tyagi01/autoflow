import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import axios from 'axios'
import { z } from 'zod'

export const providerSchema = z.enum(['gemini', 'openai', 'anthropic', 'groq', 'openrouter'])
export const modelSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,159}$/)
export const ai = axios.create({
  baseURL: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  headers: { Authorization: 'Bearer ' + process.env.AI_SERVICE_SECRET },
  timeout: 120000,
  maxRedirects: 0,
})

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  provider: { type: String, required: true },
  encrypted: { type: String, required: true, select: false },
  model: { type: String, required: true },
}, { timestamps: true })
schema.index({ userId: 1, provider: 1 }, { unique: true })
export const Credential = mongoose.model('Credential', schema)

function key() {
  const hex = process.env.CREDENTIAL_KEY || ''
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error('Expected a 32-byte hex CREDENTIAL_KEY')
  return Buffer.from(hex, 'hex')
}

export function seal(owner: string, provider: string, value: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), nonce)
  cipher.setAAD(Buffer.from(owner + ':' + provider))
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64')
}

export function unseal(owner: string, provider: string, encrypted: string) {
  const bytes = Buffer.from(encrypted, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(owner + ':' + provider))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
}

export async function resolveProvider(userId: string, provider?: string, model?: string) {
  if (!provider && model) {
    if (model.startsWith('gemini-')) provider = 'gemini'
    else if (model.startsWith('gpt-')) provider = 'openai'
    else throw new Error('Select a provider for this model')
  }
  const credential = await Credential.findOne({ userId, provider: provider ?
    providerSchema.parse(provider) : { $in: providerSchema.options } })
    .select('+encrypted').sort({ updatedAt: -1 })
  if (!credential) throw new Error('Provider unavailable')
  return {
    provider: credential.provider,
    model: model || credential.model,
    api_key: unseal(userId, credential.provider, credential.encrypted),
  }
}
