import { z } from 'zod'
import { createInterface } from 'node:readline'
import { Conversation } from '../models/conversation.model'
import { Message } from '../models/message.model'
import { Agent } from '../models/agent.model'
import { Analytics } from '../models/analytics.model'
import { randomUUID } from 'node:crypto'
import { invalidateCache, requireRedis } from '../database/redis'
import { ai, resolveProvider, Credential, unseal } from './providers'

const id = z.string().regex(/^[0-9a-f]{24}$/)
export const chatInput = z.strictObject({
  conversationId: id,
  message: z.string().trim().min(1).max(32000),
  agentId: id.optional(),
  retry: z.boolean().optional(),
})

export async function withConversation<T>(
  userId: string,
  conversationId: string,
  work: () => Promise<T>,
) {
  const redis = requireRedis()
  const key = 'active:' + userId + ':' + conversationId
  const token = randomUUID()
  if (!(await redis.set(key, token, { NX: true, EX: 150 })))
    throw new Error('Conversation busy')
  try {
    return await work()
  } finally {
    await redis
      .eval(
        "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
        { keys: [key], arguments: [token] },
      )
      .catch(() => console.warn('Conversation lease will expire'))
  }
}

export function runChat(
  userId: string,
  data: z.infer<typeof chatInput>,
  signal: AbortSignal,
  emit: (token: string) => void,
) {
  return withConversation(userId, data.conversationId, () =>
    generate(userId, data, signal, emit),
  )
}

async function generate(
  userId: string,
  data: z.infer<typeof chatInput>,
  signal: AbortSignal,
  emit: (token: string) => void,
) {
  const { conversationId, message, agentId } = data
  if (!(await Conversation.exists({ _id: conversationId, userId })))
    throw new Error('Unknown conversation')
  const agent = agentId
    ? await Agent.findOne({ _id: agentId, userId, status: 'active' })
    : null
  if (agentId && !agent) throw new Error('Unknown agent')
  const provider = await resolveProvider(
    userId,
    agent?.provider ?? undefined,
    agent?.model,
  )
  let searchKey
  if (agent?.tools.includes('web_search')) {
    const search = await Credential.findOne({
      userId,
      provider: 'tavily',
    }).select('+encrypted')
    if (!search) throw new Error('Missing search connection')
    searchKey = unseal(userId, 'tavily', search.encrypted)
  }
  const history =
    agent?.memoryEnabled === false && !data.retry
      ? []
      : await Message.find({
          conversationId,
          role: { $in: ['user', 'assistant'] },
        })
          .sort({ createdAt: -1 })
          .limit(agent?.memoryEnabled === false ? 1 : 20)
          .select('role content -_id')
          .lean()
  const cache = 'user:' + userId + ':messages:' + conversationId
  const started = Date.now()
  let answer = ''
  let completed = false
  let saved = false
  let tokensUsed
  try {
    await Conversation.updateOne(
      { _id: conversationId, userId, title: 'New Chat' },
      { title: message.replace(/\s+/g, ' ').slice(0, 70) },
    )
    // A provider failure can occur before or after the prompt was persisted.
    if (data.retry && history[0]?.role === 'user' && history[0].content === message) {
      history.shift()
    } else {
      await Message.create({ conversationId, role: 'user', content: message })
    }
    await invalidateCache(cache)
    const response = await ai.post(
      '/agents/stream',
      {
        ...provider,
        conversation_id:
          agent?.memoryEnabled === false ? undefined : conversationId,
        search_key: searchKey,
        user_id: userId,
        message,
        history: agent?.memoryEnabled === false ? [] : history.reverse(),
        system_prompt: agent?.systemPrompt,
        temperature: agent?.temperature,
        max_tokens: agent?.maxTokens,
        tools: agent?.tools ?? [],
        rag_enabled: agent?.ragEnabled ?? false,
        agent_id: agentId,
      },
      { responseType: 'stream', signal },
    )
    response.data.setEncoding('utf8')
    const lines = createInterface({ input: response.data, crlfDelay: Infinity })
    for await (const line of lines) {
      if (!line.startsWith('data:')) continue
      const event = JSON.parse(line.slice(5))
      if (event.error) throw new Error('Generation failed')
      if (typeof event.tool === 'string') {
        await Analytics.create({
          userId,
          conversationId,
          agentId,
          type: 'tool',
          toolName: event.tool,
          model: provider.model,
          success: event.success,
        }).catch(() => console.warn('Tool record failed'))
        continue
      }
      if (event.done) {
        tokensUsed = event.usage
        completed = true
        break
      }
      if (typeof event.token !== 'string') throw new Error('Invalid stream')
      answer += event.token
      emit(event.token)
    }
    if (!completed || !answer.trim() || signal.aborted)
      throw new Error('Interrupted response')
    await Message.create({ conversationId, role: 'assistant', content: answer })
    await invalidateCache(cache)
    await Conversation.updateOne(
      { _id: conversationId, userId },
      { $set: { updatedAt: new Date() } },
    )
    saved = true
    return answer
  } finally {
    await Analytics.create({
      userId,
      conversationId,
      agentId,
      type: 'chat',
      model: provider.model,
      latencyMs: Date.now() - started,
      tokensUsed,
      success: saved,
    }).catch(() => console.warn('Usage record failed'))
  }
}
