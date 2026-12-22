import { z } from 'zod'
import { ai } from '../services/providers'
import { withConversation } from '../services/chat'
import { invalidateCache } from '../database/redis'
import { Response } from 'express'

import { Conversation } from '../models/conversation.model'

import { Message } from '../models/message.model'

import { AuthRequest } from '../middleware/auth.middleware'

import crypto from 'crypto'

export async function createConversation(req: AuthRequest, res: Response) {
  const conversation = await Conversation.create({
    userId: req.userId,

    threadId: crypto.randomUUID(),
  })

  return res.json(conversation)
}

export async function getConversations(req: AuthRequest, res: Response) {
  try {
    const conversations = await Conversation.find({
      userId: req.userId,
    }).sort({
      updatedAt: -1,
    })

    return res.json(conversations)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}

import { getCache, setCache } from '../database/redis'

export async function getMessages(req: AuthRequest, res: Response) {
  const { conversationId } = req.params
  if (
    typeof conversationId !== 'string' ||
    !/^[0-9a-f]{24}$/.test(conversationId)
  ) {
    return res.sendStatus(400)
  }
  const conversation = await Conversation.exists({
    _id: conversationId,
    userId: req.userId,
  })
  if (!conversation) return res.sendStatus(404)
  const cacheKey = `user:${req.userId}:messages:${conversationId}`

  try {
    // 1. Try reading from Redis Cache
    const cachedMessages = await getCache(cacheKey)
    if (cachedMessages) {
      console.log(`[Cache Hit] Messages for conversation: ${conversationId}`)
      return res.json(JSON.parse(cachedMessages))
    }

    // 2. Fallback to MongoDB
    console.log(
      `[Cache Miss] Fetching messages from MongoDB for conversation: ${conversationId}`,
    )
    const messages = await Message.find({
      conversationId,
    }).sort({
      createdAt: 1,
    })

    // 3. Cache results for 30 minutes (1800 seconds)
    await setCache(cacheKey, JSON.stringify(messages), 1800)

    return res.json(messages)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Server error',
    })
  }
}
export async function renameConversation(req: AuthRequest, res: Response) {
  const title = z.string().trim().min(1).max(120).parse(req.body?.title)
  const updated = await Conversation.findOneAndUpdate(
    { userId: req.userId, _id: req.params.id },
    { title },
    { returnDocument: 'after' },
  )
  if (!updated) return res.sendStatus(404)
  res.json(updated)
}

export async function deleteConversation(req: AuthRequest, res: Response) {
  const id = z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .parse(req.params.id)
  const userId = req.userId!
  await withConversation(userId, id, async () => {
    const owner = { _id: id, userId }
    if (!(await Conversation.exists(owner))) return res.sendStatus(404)
    await ai.delete('/agents/memory/' + userId + '/' + id)
    await Message.deleteMany({ conversationId: id })
    await invalidateCache('user:' + userId + ':messages:' + id)
    await Conversation.deleteOne(owner)
    res.sendStatus(204)
  })
}
