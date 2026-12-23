import { Request, Response } from 'express'

import bcrypt from 'bcryptjs'

import { z } from 'zod'

import { User } from '../models/user.model'

import { generateToken } from '../utils/generate-token'

import { AuthRequest } from '../middleware/auth.middleware'

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().pipe(z.email('Invalid email address')),
  password: z.string().min(12, 'Password must be at least 12 characters').refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 bytes'),
})

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Invalid email address')),
  password: z.string().min(1, 'Password is required'),
})

function setTokenCookie(res: Response, token: string) {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
}

export async function register(
  req: Request,
  res: Response
) {
  try {
    const parsed = registerSchema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        message: 'Validation error',
        errors: parsed.error.issues.map((i) => i.message),
      })
    }

    const { name, email, password } = parsed.data

    const existingUser = await User.findOne({ email })

    if (existingUser) {
      return res.status(400).json({
        message: 'User already exists',
      })
    }

    const hashedPassword = await bcrypt.hash(password, 12)

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
    })

    const token = generateToken(user._id.toString(), user.sessionVersion)

    setTokenCookie(res, token)

    return res.status(201).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Internal server error',
    })
  }
}

export async function login(
  req: Request,
  res: Response
) {
  try {
    const parsed = loginSchema.safeParse(req.body)

    if (!parsed.success) {
      return res.status(400).json({
        message: 'Validation error',
        errors: parsed.error.issues.map((i) => i.message),
      })
    }

    const { email, password } = parsed.data

    const user = await User.findOne({ email })

    if (!user) {
      return res.status(400).json({
        message: 'Invalid credentials',
      })
    }

    const validPassword = await bcrypt.compare(
      password,
      user.password
    )

    if (!validPassword) {
      return res.status(400).json({
        message: 'Invalid credentials',
      })
    }

    const token = generateToken(user._id.toString(), user.sessionVersion)

    setTokenCookie(res, token)

    return res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Internal server error',
    })
  }
}

import { disconnectSession, disconnectUser } from '../socket/socket'
import { blacklistToken } from '../database/redis'

export async function logout(
  req: Request,
  res: Response
) {
  try {
    const token = req.cookies.token
    if (token) {
      // Blacklist token for 7 days (matching setTokenCookie maxAge)
      disconnectSession(token)
      await blacklistToken(token, 7 * 24 * 60 * 60)
    }
  } catch (error) {
    return res.status(503).json({ message: 'Could not revoke session' })
  }

  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  })

  return res.json({
    message: 'Logged out',
  })
}

export async function getMe(
  req: AuthRequest,
  res: Response
) {
  try {
    const user = await User.findById(req.userId).select('-password')

    if (!user) {
      return res.status(404).json({
        message: 'User not found',
      })
    }

    return res.json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Internal server error',
    })
  }
}
export async function updateProfile(req: AuthRequest, res: Response) {
  const data = z.strictObject({ name: z.string().trim().min(2).max(100) }).safeParse(req.body)
  if (!data.success) return res.status(400).json({ message: 'Invalid name' })
  await User.updateOne({ _id: req.userId }, { $set: data.data })
  return getMe(req, res)
}

export async function changePassword(req: AuthRequest, res: Response) {
  const data = z.strictObject({
    current: z.string().min(1),
    newPassword: z.string().min(12).refine(value => Buffer.byteLength(value) <= 72),
  }).safeParse(req.body)
  if (!data.success) return res.status(400).json({ message: 'Use at least 12 characters and at most 72 bytes' })
  const user = await User.findById(req.userId)
  if (!user || !await bcrypt.compare(data.data.current, user.password)) {
    return res.status(403).json({ message: 'Incorrect password' })
  }
  const updated = await User.findOneAndUpdate({ _id: user._id, password: user.password }, {
    $set: { password: await bcrypt.hash(data.data.newPassword, 12) },
    $inc: { sessionVersion: 1 },
  }, { returnDocument: 'after' })
  if (!updated) return res.sendStatus(409)
  disconnectUser(user.id)
  setTokenCookie(res, generateToken(user.id, updated.sessionVersion))
  return res.sendStatus(204)
}

export async function logoutAllSessions(req: AuthRequest, res: Response) {
  const user = await User.findByIdAndUpdate(
    req.userId,
    { $inc: { sessionVersion: 1 } },
    { returnDocument: 'after' },
  )
  if (!user) return res.sendStatus(404)
  disconnectUser(user.id)
  setTokenCookie(res, generateToken(user.id, user.sessionVersion))
  return res.json({ message: 'All other sessions revoked' })
}
