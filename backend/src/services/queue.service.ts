import { Queue, Worker, Job } from 'bullmq'

import fs from 'fs'
import { createRun, executeRun } from './runs'
import { Run } from '../models/run.model'
import { ai } from './providers'
import { Workflow } from '../models/workflow.model'
import { Analytics } from '../models/analytics.model'
import { Upload } from '../models/upload.model'
import { emitNotification, getIO } from '../socket/socket'

interface IngestionJobData {
  uploadId: string
  filePath: string
  originalName: string
  userId: string
}

// Parse Redis URL for BullMQ connection options
const getRedisConnectionOptions = () => {
  const url = process.env.REDIS_URL || 'redis://127.0.0.1:6379'
  try {
    const parsed = new URL(url)
    return {
      host: parsed.hostname,
      port: parseInt(parsed.port || '6379'),
      password: parsed.password || undefined,
    }
  } catch (error) {
    console.error('Failed to parse REDIS_URL, using local fallback:', error)
    return {
      host: '127.0.0.1',
      port: 6379,
    }
  }
}

const connectionOptions = getRedisConnectionOptions()

// 1. Initialize BullMQ Ingestion Queue
export const documentIngestionQueue = new Queue('document-ingestion', {
  connection: connectionOptions,
})

let ingestionWorker: Worker | null = null

// 2. Start the Background Worker
export function startIngestionWorker() {
  if (ingestionWorker) return

  ingestionWorker = new Worker(
    'document-ingestion',
    async (job: Job<IngestionJobData>) => {
      const { uploadId, filePath, originalName, userId } = job.data
      const started = Date.now()
      console.log(
        `[Queue Worker] Processing job ${job.id} for file: ${originalName}`,
      )

      try {
        if (!fs.existsSync(filePath)) {
          throw new Error(`File not found at path: ${filePath}`)
        }

        const upload = await Upload.findOne({ _id: uploadId, userId })
        if (!upload) return
        const formData = new FormData()
        formData.append(
          'file',
          new Blob([await fs.promises.readFile(filePath)]),
          originalName,
        )
        formData.append('user_id', userId)
        formData.append('upload_id', uploadId)
        if (upload.agentId)
          formData.append('agent_id', upload.agentId.toString())
        const aiResponse = await ai.post('/rag/upload', formData)

        const saved = await Upload.findByIdAndUpdate(uploadId, {
          status: 'ready',
          indexVersion: 1,
          chunks: aiResponse.data.chunks,
        })
        if (!saved) {
          await ai.delete('/rag/' + userId + '/' + uploadId)
          return
        }

        await Analytics.create({
          userId,
          type: 'rag',
          latencyMs: Date.now() - started,
          metadata: { uploadId, chunks: aiResponse.data.chunks },
        }).catch(() => console.warn('Ingestion record failed'))
        // Notify client via Socket.IO
        try {
          emitNotification(userId, {
            title: 'Knowledge Ingestion Complete',
            message: `"${originalName}" has been successfully chunked and added to your knowledge base (${aiResponse.data.chunks || 0} chunks created).`,
            type: 'success',
          })

          const io = getIO()
          io.to(`user:${userId}`).emit('knowledge:update', {
            uploadId,
            status: 'ready',
            chunks: aiResponse.data.chunks || 0,
          })
        } catch (socketErr) {
          console.warn(
            '[Queue Worker] Failed to send socket notification:',
            socketErr,
          )
        }
      } catch (error: any) {
        console.error(
          `[Queue Worker] Ingestion job ${job.id} failed:`,
          error.message || error,
        )

        // Update MongoDB Upload status to failed
        await Upload.findByIdAndUpdate(uploadId, {
          status: 'failed',
        })

        // Notify client of failure
        try {
          emitNotification(userId, {
            title: 'Knowledge Ingestion Failed',
            message: `Could not process file "${originalName}". Please try again.`,
            type: 'error',
          })

          const io = getIO()
          io.to(`user:${userId}`).emit('knowledge:update', {
            uploadId,
            status: 'failed',
          })
        } catch (socketErr) {
          console.warn(
            '[Queue Worker] Failed to send socket notification:',
            socketErr,
          )
        }

        throw new Error('Worker failed') // Re-throw to let BullMQ mark job as failed
      }
    },
    {
      connection: connectionOptions,
      concurrency: 2, // Process up to 2 uploads concurrently
    },
  )

  ingestionWorker.on('completed', (job) => {
    console.log(`[Queue Worker] Job ${job.id} completed successfully`)
  })

  ingestionWorker.on('failed', (job, err) => {
    console.error(
      `[Queue Worker] Job ${job?.id} failed with error:`,
      err.message,
    )
  })

  console.log('[Queue Worker] Document ingestion background worker started')
}

// 3. Initialize BullMQ Workflow Execution Queue
export const workflowExecutionQueue = new Queue('workflow-execution', {
  connection: connectionOptions,
})

let workflowWorker: Worker | null = null
let recovery: NodeJS.Timeout | undefined

// Syncs workflow cron schedules in BullMQ
export async function syncWorkflowSchedule(workflow: any) {
  // Remove any existing repeatable jobs for this workflow
  const repeatableJobs = await workflowExecutionQueue.getRepeatableJobs()
  for (const job of repeatableJobs) {
    if (job.name === workflow._id.toString()) {
      await workflowExecutionQueue.removeRepeatableByKey(job.key)
      console.log(
        `[Queue Service] Removed repeatable job for workflow: ${workflow._id}`,
      )
    }
  }

  // If workflow is active and trigger type is schedule, add repeatable job
  if (workflow.status === 'active' && workflow.trigger?.type === 'schedule') {
    const cronPattern = workflow.trigger.config?.cron || '0 * * * *' // Default to every hour
    await workflowExecutionQueue.add(
      workflow._id.toString(),
      { workflowId: workflow._id.toString() },
      {
        repeat: {
          pattern: cronPattern,
          tz: 'UTC',
        },
        jobId: workflow._id.toString(),
      },
    )
    console.log(
      `[Queue Service] Scheduled workflow ${workflow._id} with cron: ${cronPattern}`,
    )
  }
}

// Removes workflow from BullMQ repeatable jobs list
export async function removeWorkflowSchedule(workflowId: string) {
  const repeatableJobs = await workflowExecutionQueue.getRepeatableJobs()
  for (const job of repeatableJobs) {
    if (job.name === workflowId) {
      await workflowExecutionQueue.removeRepeatableByKey(job.key)
      console.log(
        `[Queue Service] Removed repeatable job for workflow ID: ${workflowId}`,
      )
    }
  }
}

export async function enqueueRun(runId: string, attempt: number) {
  try {
    await workflowExecutionQueue.add(
      'execute',
      { runId },
      {
        jobId: runId + '-' + attempt,
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    )
  } catch {
    await Run.updateOne(
      { _id: runId, state: 'queued', attempts: attempt },
      { state: 'failed' },
    )
    throw new Error('Queue unavailable')
  }
}

export function startWorkflowWorker() {
  if (workflowWorker) return
  workflowWorker = new Worker(
    'workflow-execution',
    async (job) => {
      if (job.data.runId) return executeRun(job.data.runId)
      const workflow = await Workflow.findOne({
        _id: job.data.workflowId,
        status: 'active',
      })
      if (!workflow || workflow.trigger?.type !== 'schedule') return
      const run = await createRun(workflow, 'schedule-' + job.id)
      await executeRun(run.id)
    },
    { connection: connectionOptions, concurrency: 5 },
  )
  // A crashed process cannot release its MongoDB lease. Mark the step for
  // explicit retry so an interrupted delivery is never repeated automatically.
  async function recover() {
    try {
      const stale = new Date(Date.now() - 5 * 60_000)
      await Run.updateMany(
        { state: 'running', updatedAt: { $lt: stale } },
        { state: 'failed' },
      )
      const queued = await Run.find({
        state: 'queued',
        updatedAt: { $lt: stale },
      }).limit(50)
      for (const run of queued) await enqueueRun(run.id, run.attempts)
    } catch {
      console.warn('Workflow recovery delayed')
    }
  }
  recovery = setInterval(recover, 60000)
  void recover()
  workflowWorker.on('failed', (job) =>
    console.warn('Workflow job failed', job?.id),
  )
}

export async function closeQueues() {
  clearInterval(recovery)
  await Promise.all([workflowWorker?.close(), ingestionWorker?.close()])
  await Promise.all([
    workflowExecutionQueue.close(),
    documentIngestionQueue.close(),
  ])
}
