import dotenv from 'dotenv'

dotenv.config()

import http from 'http'

import app from './app'

import { connectDB } from './database/connect-db'
import { connectRedis } from './database/redis'
import { startIngestionWorker, startWorkflowWorker } from './services/queue.service'

import { initSocket } from './socket/socket'

const PORT = process.env.PORT || 5000

async function startServer() {
  for (const name of ['JWT_SECRET', 'AI_SERVICE_SECRET']) {
    const minimum = name === 'JWT_SECRET' && process.env.NODE_ENV !== 'production' ? 1 : 32
    if ((process.env[name]?.length ?? 0) < minimum) throw new Error('Set a strong ' + name)
  }
  if (!/^[a-f0-9]{64}$/i.test(process.env.CREDENTIAL_KEY || '') || !process.env.CLIENT_URL) {
    throw new Error('Set CLIENT_URL and a 32-byte hex CREDENTIAL_KEY')
  }
  await connectDB()
  await connectRedis()
  startIngestionWorker()
  startWorkflowWorker()

  const server = http.createServer(app)

  initSocket(server)

  server.listen(PORT, () => {
    console.log(
      `Server running on port ${PORT}`
    )
  })
}

startServer()