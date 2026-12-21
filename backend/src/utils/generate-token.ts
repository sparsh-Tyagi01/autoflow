import jwt from 'jsonwebtoken'

export function generateToken(
  userId: string, sessionVersion = 0
) {
  return jwt.sign(
    {
      userId, sessionVersion,
    },
    process.env.JWT_SECRET!,
    {
      expiresIn: '7d',
      jwtid: crypto.randomUUID(),
    }
  )
}