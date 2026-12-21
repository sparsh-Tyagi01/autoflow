import express from 'express'

import {
  createWorkflow, triggerWorkflow,
  getWorkflows,
  getWorkflowById,
  updateWorkflow,
  deleteWorkflow,
} from '../controllers/workflow.controller'

import { protect } from '../middleware/auth.middleware'

const router = express.Router()

router.use(protect)

router.post('/', createWorkflow)
router.post('/:id/trigger', triggerWorkflow)

router.get('/', getWorkflows)

router.get('/:id', getWorkflowById)

router.put('/:id', updateWorkflow)

router.delete('/:id', deleteWorkflow)

export default router
