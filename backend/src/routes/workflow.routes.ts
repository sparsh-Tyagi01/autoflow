import express from 'express'

import {
  rotateWebhook, webhook, createWorkflow, triggerWorkflow, history, inspect, transition,
  getWorkflows,
  getWorkflowById,
  updateWorkflow,
  deleteWorkflow,
} from '../controllers/workflow.controller'

import { protect } from '../middleware/auth.middleware'

const router = express.Router()

router.post('/:id/webhook', webhook)
router.use(protect)
router.post('/:id/webhook/rotate', rotateWebhook)

router.post('/', createWorkflow)
router.post('/:id/trigger', triggerWorkflow)

router.get('/:id/runs', history)
router.get('/:id/runs/:runId', inspect)
router.post('/:id/runs/:runId', transition)
router.get('/', getWorkflows)

router.get('/:id', getWorkflowById)

router.put('/:id', updateWorkflow)

router.delete('/:id', deleteWorkflow)

export default router
