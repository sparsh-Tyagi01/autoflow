import { Server } from 'socket.io'
import type { Server as HttpServer } from 'node:http'
import cookieParser from 'cookie-parser'
import { authenticate } from '../middleware/auth.middleware'
import { withinLimit } from '../middleware/rate-limit.middleware'
import { sessionKey } from '../database/redis'
import { chatInput, runChat } from '../services/chat'

let io: Server

export function disconnectSession(token: string) {
  io?.in(sessionKey(token)).disconnectSockets(true)
}

export function disconnectUser(userId: string) {
  io?.in('user:' + userId).disconnectSockets(true)
}

export function initSocket(server: HttpServer) {
  io = new Server(server, {
    cors: { origin: process.env.CLIENT_URL, credentials: true },
    allowRequest: (req, callback) => callback(null, req.headers.origin === process.env.CLIENT_URL),
  })
  io.engine.use(cookieParser())
  io.use(async (socket, next) => {
    try {
      const token = (socket.request as import('express').Request).cookies.token
      socket.data.session = await authenticate(token)
      socket.data.token = token
      next()
    } catch {
      next(new Error('Unauthorized'))
    }
  })
  io.on('connection', socket => {
    const { userId, expires } = socket.data.session
    socket.join('user:' + userId)
    socket.join(sessionKey(socket.data.token))
    const timer = setTimeout(() => socket.disconnect(true), expires - Date.now())
    let active: AbortController | undefined
    socket.on('disconnect', () => {
      clearTimeout(timer)
      active?.abort()
    })
    socket.on('chat:cancel', () => active?.abort())
    socket.on('chat:message', async input => {
      const parsed = chatInput.safeParse(input)
      if (!parsed.success || active) {
        socket.emit('chat:error', { error: 'Invalid request or chat already active' })
        return
      }
      const { conversationId } = parsed.data
      active = new AbortController()
      try {
        await authenticate(socket.data.token)
        if (!await withinLimit('chat:' + userId, 20)) throw new Error('Rate limited')
        socket.emit('chat:start', { conversationId })
        const signal = AbortSignal.any([active.signal, AbortSignal.timeout(120000)])
        const message = await runChat(userId, parsed.data, signal,
          token => socket.emit('chat:token', { conversationId, token }))
        socket.emit('chat:end', { conversationId, message })
      } catch {
        socket.emit('chat:error', { conversationId, error: active.signal.aborted ?
          'Generation stopped' : 'Chat failed. Check your provider in Settings and retry.' })
      } finally {
        active = undefined
      }
    })
  })
  return io
}
export function getIO() {
  if (!io) {
    throw new Error('Socket.io not initialized')
  }

  return io
}

// Emit notification to user
export function emitNotification(
  userId: string,
  notification: { title: string; message: string; type: string }
) {
  if (io) {
    io.to(`user:${userId}`).emit('notification', notification)
  }
}
