import { Queue, Worker, Job } from 'bullmq'

import fs from 'fs'
import { ai, resolveProvider } from './providers'
import { Workflow } from '../models/workflow.model'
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
      console.log(`[Queue Worker] Processing job ${job.id} for file: ${originalName}`)

      try {
        if (!fs.existsSync(filePath)) {
          throw new Error(`File not found at path: ${filePath}`)
        }

        const upload = await Upload.findOne({ _id: uploadId, userId })
        if (!upload) return
        const formData = new FormData()
        formData.append('file', new Blob([await fs.promises.readFile(filePath)]), originalName)
        formData.append('user_id', userId)
        formData.append('upload_id', uploadId)
        if (upload.agentId) formData.append('agent_id', upload.agentId.toString())
        const aiResponse = await ai.post('/rag/upload', formData)

        const saved = await Upload.findByIdAndUpdate(uploadId, {
          status: 'ready', indexVersion: 1, chunks: aiResponse.data.chunks,
        })
        if (!saved) {
          await ai.delete('/rag/' + userId + '/' + uploadId)
          return
        }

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
          console.warn('[Queue Worker] Failed to send socket notification:', socketErr)
        }

      } catch (error: any) {
        console.error(`[Queue Worker] Ingestion job ${job.id} failed:`, error.message || error)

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
          console.warn('[Queue Worker] Failed to send socket notification:', socketErr)
        }

        throw new Error('Worker failed') // Re-throw to let BullMQ mark job as failed
      }
    },
    {
      connection: connectionOptions,
      concurrency: 2, // Process up to 2 uploads concurrently
    }
  )

  ingestionWorker.on('completed', (job) => {
    console.log(`[Queue Worker] Job ${job.id} completed successfully`)
  })

  ingestionWorker.on('failed', (job, err) => {
    console.error(`[Queue Worker] Job ${job?.id} failed with error:`, err.message)
  })

  console.log('[Queue Worker] Document ingestion background worker started')
}

// 3. Initialize BullMQ Workflow Execution Queue
export const workflowExecutionQueue = new Queue('workflow-execution', {
  connection: connectionOptions,
})

let workflowWorker: Worker | null = null

// Syncs workflow cron schedules in BullMQ
export async function syncWorkflowSchedule(workflow: any) {
  // Remove any existing repeatable jobs for this workflow
  const repeatableJobs = await workflowExecutionQueue.getRepeatableJobs()
  for (const job of repeatableJobs) {
    if (job.name === workflow._id.toString()) {
      await workflowExecutionQueue.removeRepeatableByKey(job.key)
      console.log(`[Queue Service] Removed repeatable job for workflow: ${workflow._id}`)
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
          pattern: cronPattern, tz: 'UTC',
        },
        jobId: workflow._id.toString(),
      }
    )
    console.log(`[Queue Service] Scheduled workflow ${workflow._id} with cron: ${cronPattern}`)
  }
}

// Removes workflow from BullMQ repeatable jobs list
export async function removeWorkflowSchedule(workflowId: string) {
  const repeatableJobs = await workflowExecutionQueue.getRepeatableJobs()
  for (const job of repeatableJobs) {
    if (job.name === workflowId) {
      await workflowExecutionQueue.removeRepeatableByKey(job.key)
      console.log(`[Queue Service] Removed repeatable job for workflow ID: ${workflowId}`)
    }
  }
}

// 4. Start the Workflow Execution Worker
export function startWorkflowWorker() {
  if (workflowWorker) return

  workflowWorker = new Worker(
    'workflow-execution',
    async (job: Job<{ workflowId: string }>) => {
      const { workflowId } = job.data
      console.log(`[Queue Worker] Executing scheduled workflow: ${workflowId}`)

      try {
        const workflow = await Workflow.findById(workflowId)
        if (!workflow) {
          console.warn(`[Queue Worker] Workflow ${workflowId} not found, ignoring.`)
          return
        }

        if (workflow.status !== 'active') {
          console.warn(`[Queue Worker] Workflow ${workflowId} is not active, ignoring.`)
          return
        }

        if (job.name !== 'manual' && workflow.trigger?.type !== 'schedule') return
        console.log(`[Queue Worker] Running nodes for workflow "${workflow.name}"`)
        
        if (workflow.edges.length || !workflow.nodes.some((step) => step.type === 'ai')) {
          throw new Error('Expected a linear workflow with an AI step')
        }
        let context = "Workflow execution triggered."
        
        // Simple sequential nodes execution
        for (const node of workflow.nodes) {
          console.log(`[Queue Worker] Executing node: ${node.label} (${node.type})`)
          
          if (node.type === 'ai') {
            const prompt = node.config?.prompt || "Execute automated task step"
            const userId = workflow.userId.toString()
            const provider = await resolveProvider(userId, node.config?.provider, node.config?.model)
            const response = await ai.post('/agents/run', {
              ...provider, user_id: userId, message: prompt + '\nContext: ' + context,
              temperature: node.config?.temperature ?? 0.7,
              system_prompt: node.config?.systemPrompt || 'Complete this workflow step.',
            })
            context = response.data.response
          } else if (node.type === 'api') {
            throw new Error('HTTP integration requires an approved destination')
          } else if (node.type === 'delay') {
            const duration = node.config?.duration || 1000
            await new Promise(resolve => setTimeout(resolve, duration))
          } else if (node.type !== 'trigger') {
            throw new Error('Unsupported workflow step')
          }
        }

        // Update last run metrics in MongoDB
        await Workflow.findByIdAndUpdate(workflowId, {
          lastRunAt: new Date(),
          lastOutput: context.slice(0, 64000),
          lastRunStatus: 'succeeded',
          $inc: { runCount: 1 }
        })

        console.log(`[Queue Worker] Workflow "${workflow.name}" (${workflowId}) run completed successfully.`)

        // Notify client over socket
        try {
          const { emitNotification } = require('../socket/socket')
          emitNotification(workflow.userId.toString(), {
            title: 'Workflow Run Complete',
            message: `Your scheduled workflow "${workflow.name}" completed running successfully.`,
            type: 'success',
          })
        } catch (socketErr) {
          console.warn('[Queue Worker] Failed to send socket notification for workflow run:', socketErr)
        }

      } catch (error: any) {
        await Workflow.updateOne({ _id: workflowId }, {
          lastRunAt: new Date(), lastRunStatus: 'failed', lastOutput: '',
        })
        console.error(`[Queue Worker] Scheduled workflow ${workflowId} execution failed:`, error.message || error)
        throw new Error('Worker failed')
      }
    },
    {
      connection: connectionOptions,
      concurrency: 5,
    }
  )

  workflowWorker.on('completed', (job) => {
    console.log(`[Queue Worker] Workflow job ${job.id} completed successfully`)
  })

  workflowWorker.on('failed', (job, err) => {
    console.error(`[Queue Worker] Workflow job ${job?.id} failed with error:`, err.message)
  })

  console.log('[Queue Worker] Scheduled workflows background worker started')
}
