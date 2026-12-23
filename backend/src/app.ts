import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'

import { rateLimit } from './middleware/rate-limit.middleware'

import authRoutes from './routes/auth.routes'
import chatRoutes from './routes/chat.routes'
import conversationRoutes from './routes/conversation.routes'
import agentRoutes from './routes/agent.routes'
import knowledgeRoutes from './routes/knowledge.routes'
import workflowRoutes from './routes/workflow.routes'
import analyticsRoutes from './routes/analytics.routes'

import providers from './routes/providers'
import { ZodError } from 'zod'

const app = express()
app.use((req, res, next) => {
  const origin = req.get('origin')
  if (origin && origin !== process.env.CLIENT_URL) return res.sendStatus(403)
  next()
})

app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
)

app.use(express.json())

app.use(cookieParser())

// Rate limiting
app.use('/api/auth', rateLimit({ windowMs: 60 * 1000, max: 20 }))
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 60 }))

app.use('/api/providers', providers)
app.use('/api/auth', authRoutes)
app.use('/api/chat', chatRoutes)
app.use('/api/conversations', conversationRoutes)
app.use('/api/agents', agentRoutes)
app.use('/api/knowledge', knowledgeRoutes)
app.use('/api/workflows', workflowRoutes)
app.use('/api/analytics', analyticsRoutes)

app.get('/', (req, res) => {
  res.json({
    message: 'AutoFlow API Gateway Running',
    version: '1.0.0',
  })
})

const handleError: express.ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.status === 415) {
    return res.status(415).json({ message: 'File type not supported' })
  }
  const invalid = error instanceof ZodError || error.name === 'CastError' ||
    error.name === 'MulterError' || error.status === 400
  res.status(invalid ? 400 : 500).json({ message: invalid ? 'Invalid request' : 'Request failed' })
}
app.use(handleError)

export default app