import { Response } from 'express'

import { z } from 'zod'

import { Workflow } from '../models/workflow.model'

import { AuthRequest } from '../middleware/auth.middleware'

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { enqueueRun } from '../services/queue.service'
import {
  compileGraph,
  createWorkflowSchema,
  updateSchema,
} from '../services/graph'
import { createRun } from '../services/runs'
import { Run } from '../models/run.model'

export async function triggerWorkflow(req: AuthRequest, res: Response) {
  const workflow = await Workflow.findOne({
    _id: req.params.id,
    userId: req.userId,
    status: 'active',
  })
  if (!workflow) return res.sendStatus(404)
  const key = z
    .string()
    .uuid()
    .parse(req.get('Idempotency-Key') ?? randomUUID())
  const run = await createRun(workflow, key)
  if (run.state === 'queued') await enqueueRun(run.id, run.attempts)
  res.status(202).json({ runId: run.id })
}

export async function history(req: AuthRequest, res: Response) {
  const runs = await Run.find({ userId: req.userId, workflowId: req.params.id })
    .sort({ createdAt: -1 })
    .limit(25)
    .select('-definition -steps.output -output')
  res.json(runs)
}

export async function inspect(req: AuthRequest, res: Response) {
  const run = await Run.findOne({
    userId: req.userId,
    workflowId: req.params.id,
    _id: req.params.runId,
  })
  if (!run) return res.sendStatus(404)
  res.json(run)
}

export async function transition(req: AuthRequest, res: Response) {
  const { action, attempts } = z
    .object({
      action: z.enum(['approve', 'retry', 'cancel']),
      attempts: z.number().int().nonnegative(),
    })
    .parse(req.body)
  const cancel = action === 'cancel'
  const states: Array<'queued' | 'running' | 'waiting' | 'failed'> = cancel
    ? ['queued', 'running', 'waiting']
    : [action === 'approve' ? 'waiting' : 'failed']
  const run = await Run.findOneAndUpdate(
    {
      _id: req.params.runId,
      workflowId: req.params.id,
      userId: req.userId,
      attempts,
      state: { $in: states },
    },
    { state: cancel ? 'cancelled' : 'queued' },
    { returnDocument: 'after' },
  )
  if (!run) return res.sendStatus(409)
  if (!cancel) await enqueueRun(run.id, run.attempts)
  res.sendStatus(204)
}

export async function createWorkflow(req: AuthRequest, res: Response) {
  try {
    const parsed = createWorkflowSchema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        message: 'Validation error',
        errors: parsed.error.issues.map((i) => i.message),
      })
    }

    try {
      compileGraph(parsed.data)
    } catch {
      return res.sendStatus(422)
    }
    const workflow = await Workflow.create({
      ...parsed.data,
      userId: req.userId,
    })

    if (workflow.status === 'active') {
      const { syncWorkflowSchedule } = require('../services/queue.service')
      await syncWorkflowSchedule(workflow).catch((err: any) =>
        console.error('Failed to sync workflow schedule on create:', err),
      )
    }

    return res.status(201).json(workflow)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to create workflow',
    })
  }
}

export async function getWorkflows(req: AuthRequest, res: Response) {
  try {
    const workflows = await Workflow.find({
      userId: req.userId,
    }).sort({ updatedAt: -1 })

    return res.json(workflows)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to fetch workflows',
    })
  }
}

export async function getWorkflowById(req: AuthRequest, res: Response) {
  try {
    const workflow = await Workflow.findOne({
      _id: req.params.id,
      userId: req.userId,
    })

    if (!workflow) {
      return res.status(404).json({
        message: 'Workflow not found',
      })
    }

    return res.json(workflow)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to fetch workflow',
    })
  }
}

export async function updateWorkflow(req: AuthRequest, res: Response) {
  try {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success)
      return res.status(400).json({ message: 'Invalid workflow update' })
    const previous = await Workflow.findOne({
      _id: req.params.id,
      userId: req.userId,
    }).lean()
    if (!previous) return res.sendStatus(404)
    const expected = req.get('If-Match')?.replace(/^"|"$/g, '')
    if (expected && expected !== String(previous.__v))
      return res.sendStatus(409)
    if (parsed.data.status !== 'paused') {
      try {
        compileGraph({
          nodes: previous.nodes,
          edges: previous.edges,
          ...parsed.data,
        })
      } catch {
        return res.sendStatus(422)
      }
    }
    const workflow = await Workflow.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.userId,
        __v: previous.__v,
      },
      { $set: parsed.data, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true },
    )

    if (!workflow) {
      return res.status(404).json({
        message: 'Workflow not found',
      })
    }

    // Sync workflow repeatable job
    const { syncWorkflowSchedule } = require('../services/queue.service')
    await syncWorkflowSchedule(workflow).catch((err: any) =>
      console.error('Failed to sync workflow schedule on update:', err),
    )

    return res.json(workflow)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to update workflow',
    })
  }
}

export async function deleteWorkflow(req: AuthRequest, res: Response) {
  try {
    const workflow = await Workflow.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    })

    if (!workflow) {
      return res.status(404).json({
        message: 'Workflow not found',
      })
    }

    await Run.deleteMany({ workflowId: workflow._id, userId: req.userId })
    // Remove repeatable job
    const { removeWorkflowSchedule } = require('../services/queue.service')
    await removeWorkflowSchedule(req.params.id).catch((err: any) =>
      console.error('Failed to remove workflow schedule on delete:', err),
    )

    return res.json({
      message: 'Workflow deleted',
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to delete workflow',
    })
  }
}

function tokenHash(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export async function rotateWebhook(req: AuthRequest, res: Response) {
  const token = randomBytes(32).toString('hex')
  const result = await Workflow.updateOne(
    { _id: req.params.id, userId: req.userId, 'trigger.type': 'webhook' },
    { webhookHash: tokenHash(token) },
  )
  if (!result.matchedCount) return res.sendStatus(404)
  res.set('Cache-Control', 'no-store').json({ token })
}

export async function webhook(req: AuthRequest, res: Response) {
  const auth = req.get('authorization')
  if (!auth?.startsWith('Bearer ')) return res.sendStatus(401)
  const workflow = await Workflow.findOne({
    _id: req.params.id,
    status: 'active',
    'trigger.type': 'webhook',
    webhookHash: tokenHash(auth.slice(7)),
  })
  if (!workflow) return res.sendStatus(404)
  const key = z.string().uuid().parse(req.get('Idempotency-Key'))
  const input = z.string().max(16000).parse(req.body?.input)
  const run = await createRun(workflow, 'hook-' + key, input)
  if (run.state === 'queued') await enqueueRun(run.id, run.attempts)
  res.status(202).json({ runId: run.id })
}
