import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { User } from '../models/user.model'
import { isTokenBlacklisted } from '../database/redis'

export interface AuthRequest extends Request {
  userId?: string
}

export async function authenticate(token: unknown) {
  if (typeof token !== 'string') throw new Error('Missing session')
  const claims = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] })
  if (typeof claims === 'string' || typeof claims.userId !== 'string' || !claims.exp ||
      await isTokenBlacklisted(token)) throw new Error('Invalid session')
  const user = await User.findById(claims.userId).select('sessionVersion')
  if (!user || user.sessionVersion !== (claims.sessionVersion ?? 0)) throw new Error('Expired session')
  return { userId: user.id as string, expires: claims.exp * 1000 }
}

export async function protect(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    req.userId = (await authenticate(req.cookies.token)).userId
  } catch {
    return res.status(401).json({ message: 'Unauthorized' })
  }
  next()
}
