import { Router } from 'express'
import { z } from 'zod'
import { protect, AuthRequest } from '../middleware/auth.middleware'
import { Credential, ai, modelSchema, providerSchema, seal } from '../services/providers'

const router = Router()
router.use(protect)
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/', async (req: AuthRequest, res) => {
  res.json(await Credential.find({ userId: req.userId }).select('provider model -_id').sort({ updatedAt: -1 }))
})

const services = z.enum([...providerSchema.options, 'tavily', 'resend'])
const input = z.strictObject({
  provider: services,
  apiKey: z.string().regex(/^[!-~]{8,1024}$/),
  model: modelSchema.optional(),
})

router.put('/', async (req: AuthRequest, res) => {
  const { provider, apiKey, model } = input.parse(req.body)
  const userId = req.userId!
  if (provider === 'tavily' || provider === 'resend') {
    await Credential.updateOne({ userId, provider }, {
      $set: { model: provider === 'resend' ? 'Email' : 'Web search', encrypted: seal(userId, provider, apiKey) },
    }, { upsert: true })
    return res.json({ provider, model: provider === 'resend' ? 'Email' : 'Web search' })
  }
  let models: string[]
  try {
    const response = await ai.post('/agents/models', { provider, api_key: apiKey }, { timeout: 15000 })
    models = response.data.filter((name: string) => modelSchema.safeParse(name).success)
  } catch {
    return res.status(422).json({ message: 'Provider connection failed. Check the key and try again.' })
  }
  if (!model) return res.json({ models })
  if (!models.includes(model)) return res.status(422).json({ message: 'Model unavailable' })
  await Credential.updateOne({ userId, provider }, {
    $set: { model, encrypted: seal(userId, provider, apiKey) },
  }, { upsert: true })
  res.json({ provider, model })
})

router.delete('/:provider', async (req: AuthRequest, res) => {
  await Credential.deleteOne({ userId: req.userId, provider: services.parse(req.params.provider) })
  res.sendStatus(204)
})

export default router
