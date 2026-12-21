import { Response } from 'express'
import { AuthRequest } from '../middleware/auth.middleware'
import { chatInput, runChat } from '../services/chat'

export async function chat(req: AuthRequest, res: Response) {
  const data = chatInput.parse(req.body)
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  res.type('text/plain')
  try {
    await runChat(req.userId!, data, AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
      token => res.write(token))
    res.end()
  } catch {
    if (res.headersSent) res.destroy()
    else res.status(422).json({ message: 'Check conversation access and model connection' })
  }
}
