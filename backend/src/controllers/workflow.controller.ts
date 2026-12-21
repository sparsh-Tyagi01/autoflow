import { Response } from 'express'

import { z } from 'zod/v4'

import { Workflow } from '../models/workflow.model'

import { AuthRequest } from '../middleware/auth.middleware'

import { workflowExecutionQueue } from '../services/queue.service'
import { modelSchema, providerSchema } from '../services/providers'

const baseNode = z.object({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(120),
  position: z.object({ x: z.number(), y: z.number() }).optional(),
})
const node = z.discriminatedUnion('type', [
  baseNode.extend({ type: z.literal('trigger'), config: z.strictObject({}).optional() }),
  baseNode.extend({ type: z.literal('ai'), config: z.strictObject({
    prompt: z.string().trim().min(1).max(16000),
    provider: providerSchema.optional(), model: modelSchema.optional(),
    temperature: z.number().min(0).max(2).optional(),
    systemPrompt: z.string().max(8000).optional(),
  }) }),
  baseNode.extend({ type: z.literal('delay'), config: z.strictObject({
    duration: z.number().int().min(1).max(60000),
  }) }),
])

const createWorkflowSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  nodes: z.array(node).max(20).optional(),
  edges: z.array(z.never()).optional(),
  trigger: z.discriminatedUnion('type', [
    z.object({ type: z.literal('manual') }),
    z.object({ type: z.literal('schedule'), config: z.object({
      cron: z.enum(['0 * * * *', '0 9 * * *', '0 9 * * 1']),
    }) }),
  ]).optional(),
})
const updateSchema = createWorkflowSchema.partial().extend({
  status: z.enum(['draft', 'active', 'paused', 'archived']).optional(),
})

export async function triggerWorkflow(req: AuthRequest, res: Response) {
  const workflow = await Workflow.findOne({ _id: req.params.id, userId: req.userId, status: 'active' })
  if (!workflow) return res.sendStatus(404)
  if (!workflow.nodes.some(step => step.type === 'ai')) return res.sendStatus(422)
  const job = await workflowExecutionQueue.add('manual', { workflowId: workflow.id },
    { removeOnComplete: 100, removeOnFail: 100 })
  res.status(202).json({ jobId: job.id })
}

export async function createWorkflow(
  req: AuthRequest,
  res: Response
) {
  try {
    const parsed = createWorkflowSchema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        message: 'Validation error',
        errors: parsed.error.issues.map((i) => i.message),
      })
    }

    const workflow = await Workflow.create({
      ...parsed.data,
      userId: req.userId,
    })

    if (workflow.status === 'active') {
      const { syncWorkflowSchedule } = require('../services/queue.service')
      await syncWorkflowSchedule(workflow).catch((err: any) =>
        console.error('Failed to sync workflow schedule on create:', err)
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

export async function getWorkflows(
  req: AuthRequest,
  res: Response
) {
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

export async function getWorkflowById(
  req: AuthRequest,
  res: Response
) {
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

export async function updateWorkflow(
  req: AuthRequest,
  res: Response
) {
  try {
    const parsed = updateSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ message: 'Invalid workflow update' })
    const workflow = await Workflow.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.userId,
      },
      { $set: parsed.data },
      { new: true, runValidators: true }
    )

    if (!workflow) {
      return res.status(404).json({
        message: 'Workflow not found',
      })
    }

    // Sync workflow repeatable job
    const { syncWorkflowSchedule } = require('../services/queue.service')
    await syncWorkflowSchedule(workflow).catch((err: any) =>
      console.error('Failed to sync workflow schedule on update:', err)
    )

    return res.json(workflow)
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to update workflow',
    })
  }
}

export async function deleteWorkflow(
  req: AuthRequest,
  res: Response
) {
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

    // Remove repeatable job
    const { removeWorkflowSchedule } = require('../services/queue.service')
    await removeWorkflowSchedule(req.params.id).catch((err: any) =>
      console.error('Failed to remove workflow schedule on delete:', err)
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
