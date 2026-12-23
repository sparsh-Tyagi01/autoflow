import express from 'express'

import {
  register,
  login,
  logout,
  logoutAllSessions,
  getMe, updateProfile, changePassword,
} from '../controllers/auth.controller'

import { protect } from '../middleware/auth.middleware'

const router = express.Router()

router.post('/register', register)

router.post('/login', login)

router.post('/logout', logout)

router.post('/logout-all', protect, logoutAllSessions)

router.get('/me', protect, getMe)

router.put('/profile', protect, updateProfile)
router.put('/password', protect, changePassword)

export default router