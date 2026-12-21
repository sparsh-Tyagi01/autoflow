import { RequestHandler } from 'express'
import { requireRedis } from '../database/redis'

export async function withinLimit(key: string, max: number, windowMs = 60000) {
  const count = await requireRedis().eval(`
    local count = redis.call('INCR', KEYS[1])
    if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
    return count
  `, { keys: ['limit:' + key], arguments: [String(windowMs)] })
  return Number(count) <= max
}

export function rateLimit({ windowMs, max }: { windowMs: number, max: number }): RequestHandler {
  return async (req, res, next) => {
    if (!await withinLimit(req.baseUrl + ':' + req.ip, max, windowMs)) {
      res.status(429).json({ message: 'Too many requests' })
      return
    }
    next()
  }
}
