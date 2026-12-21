const test = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { seal, unseal } = require('./src/services/providers')
const { chatInput } = require('./src/services/chat')

test('stored keys are bound to the user and provider', () => {
  process.env.CREDENTIAL_KEY = randomBytes(32).toString('hex')
  const encrypted = seal('owner', 'gemini', 'secret')
  assert.equal(unseal('owner', 'gemini', encrypted), 'secret')
  assert.throws(() => unseal('other', 'gemini', encrypted))
  assert.throws(() => unseal('owner', 'openai', encrypted))
  assert.notEqual(encrypted, seal('owner', 'gemini', 'secret'))
})

test('chat accepts references and rejects client-supplied config', () => {
  const input = { conversationId: 'a'.repeat(24), message: 'hello' }
  assert.deepEqual(chatInput.parse(input), input)
  assert.throws(() => chatInput.parse({ ...input, agentConfig: {} }))
  assert.throws(() => chatInput.parse({ ...input, userId: 'other' }))
})

test('legacy agent models stay with their original provider', async t => {
  const { Credential, resolveProvider } = require('./src/services/providers')
  const providers = []
  t.mock.method(Credential, 'findOne', filter => {
    providers.push(filter.provider)
    return { select: () => ({ sort: async () => null }) }
  })
  await assert.rejects(resolveProvider('owner', undefined, 'gemini-2.5-flash-lite'), /unavailable/)
  await assert.rejects(resolveProvider('owner', undefined, 'gpt-4.1'), /unavailable/)
  await assert.rejects(resolveProvider('owner', undefined, 'unknown'), /Select a provider/)
  assert.deepEqual(providers, ['gemini', 'openai'])
})
