import express from 'express'

import { chat } from '../controllers/chat.controller'

const router = express.Router()

import { protect } from '../middleware/auth.middleware'
router.post('/', protect, chat)

export default router