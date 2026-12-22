const { MongoMemoryServer } = require('mongodb-memory-server-core')
const { spawn } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const assert = require('node:assert/strict')
const { setTimeout: pause } = require('node:timers/promises')
const { mkdtemp, rm } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { once } = require('node:events')
const { createServer } = require('node:net')

async function test() {
  const mongo = await MongoMemoryServer.create()
  const directory = await mkdtemp(join(tmpdir(), 'autoflow-'))
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const port = String(listener.address().port)
  await new Promise((resolve) => listener.close(resolve))
  const redis = spawn('redis-server', [
    '--bind',
    '127.0.0.1',
    '--port',
    port,
    '--save',
    '',
    '--appendonly',
    'no',
    '--dir',
    directory,
  ])
  try {
    Object.assign(process.env, {
      MONGO_URI: mongo.getUri(),
      REDIS_URL: 'redis://127.0.0.1:' + port,
      CLIENT_URL: 'http://localhost:3000',
      JWT_SECRET: randomBytes(32).toString('hex'),
      AI_SERVICE_SECRET: randomBytes(32).toString('hex'),
      CREDENTIAL_KEY: randomBytes(32).toString('hex'),
    })
    await pause(200)
    assert.equal(redis.exitCode, null)
    const app = require('./dist/app').default
    await require('./dist/database/connect-db').connectDB()
    await require('./dist/database/redis').connectRedis()
    require('./dist/services/queue.service').startWorkflowWorker()
    const server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const url = 'http://127.0.0.1:' + server.address().port + '/api'
    async function account(name) {
      const result = await fetch(url + '/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: name + '@example.org',
          name,
          password: 'sample-password-123',
        }),
      })
      assert.equal(result.status, 201)
      const cookie = result.headers.get('set-cookie').split(';')[0]
      return async (
        path,
        method = 'GET',
        body,
        expected = 200,
        headers = {},
      ) => {
        const response = await fetch(url + (path.startsWith('/agents') ? path : '/workflows' + path), {
          method,
          body: JSON.stringify(body),
          headers: { cookie, 'Content-Type': 'application/json', ...headers },
        })
        const content = await response.text()
        assert.equal(
          response.status,
          expected,
          path + ' ' + content.slice(0, 200),
        )
        return content.startsWith('{') || content.startsWith('[')
          ? JSON.parse(content)
          : content
      }
    }
    const owner = await account('owner')
    const other = await account('stranger')
    const agent = await owner('/agents', 'POST', {
      name: 'First', provider: 'gemini', model: 'fixture',
    }, 201)
    const agentPath = '/agents/' + agent._id
    const precondition = { 'If-Match': '"0"' }
    const changed = await owner(agentPath, 'PUT', { name: 'Second' }, 200, precondition)
    assert.equal(changed.__v, 1)
    assert.equal(changed.revisions, undefined)
    await owner(agentPath, 'PUT', { name: 'Stale' }, 412, precondition)
    await other(agentPath + '/versions', 'GET', undefined, 404)
    const [original] = await owner(agentPath + '/versions')
    assert.equal(original.name, 'First')
    const restored = await owner(agentPath, 'PUT', original)
    assert.equal(restored.name, 'First')
    assert.equal(restored.__v, 2)
    assert.equal((await owner(agentPath + '/versions'))[0].revisions, undefined)
    const { Credential, seal, ai } = require('./dist/services/providers')
    const { Conversation } = require('./dist/models/conversation.model')
    const { Message } = require('./dist/models/message.model')
    const { runChat } = require('./dist/services/chat')
    const userId = agent.userId
    const conversation = await Conversation.create({ userId, threadId: crypto.randomUUID() })
    await Credential.create({
      userId, provider: 'gemini', model: 'fixture',
      encrypted: seal(userId, 'gemini', 'fixture'),
    })
    const conversationId = conversation.id
    const originalPost = ai.post
    try {
      ai.post = async (_, payload) => {
        assert.deepEqual(payload.history, [])
        throw new Error('Synthetic model failure')
      }
      for (const retry of [false, true]) {
        await assert.rejects(runChat(userId, { conversationId, message: 'Hello', retry },
          new AbortController().signal, () => {}), /Synthetic model failure/)
      }
      assert.equal(await Message.countDocuments({ conversationId }), 1)
    } finally {
      ai.post = originalPost
    }
    const nodes = ['trigger', 'transform', 'approval', 'transform'].map(
      (type, i) => ({
        id: String(i),
        type,
        label: type,
        config:
          type === 'transform'
            ? { template: i === 1 ? 'alpha' : '{{input}} beta' }
            : {},
      }),
    )
    const flow = await owner('', 'POST', { name: 'demo', nodes }, 201)
    const path = '/' + flow._id
    await owner(path, 'PUT', { status: 'active' })
    const headers = { 'Idempotency-Key': crypto.randomUUID() }
    const start = () => owner(path + '/trigger', 'POST', {}, 202, headers)
    const [first, duplicate] = await Promise.all([start(), start()])
    assert.deepEqual(first, duplicate)
    assert.deepEqual(await start(), first)
    const route = path + '/runs/' + first.runId
    async function wait(state) {
      for (let i = 0; i < 50; i++) {
        const run = await owner(route)
        if (run.state === state) return run
        await pause(100)
      }
      throw Error('Timeout ' + state)
    }
    const waiting = await wait('waiting')
    await other(route, 'GET', undefined, 404)
    const action = { attempts: waiting.attempts, action: 'approve' }
    await other(route, 'POST', action, 409)
    await owner(route, 'POST', action, 204)
    await owner(route, 'POST', action, 409)
    const done = await wait('succeeded')
    assert.equal(done.output, 'alpha beta')
    assert.equal(done.steps.length, 4)
    const pending = await owner(path + '/trigger', 'POST', {}, 202)
    const stop = path + '/runs/' + pending.runId
    for (let i = 0; i < 60; i++) {
      const status = await owner(stop)
      if (status.state === 'waiting') {
        await owner(
          stop,
          'POST',
          { action: 'cancel', attempts: status.attempts },
          204,
        )
        break
      }
      await pause(50)
    }
    assert.equal((await owner(stop)).state, 'cancelled')
    const hook = await owner(
      '',
      'POST',
      {
        name: 'hook',
        nodes: [nodes[0], nodes[3]],
        trigger: { type: 'webhook' },
      },
      201,
    )
    const hookPath = '/' + hook._id
    await owner(hookPath, 'PUT', { status: 'active' })
    const { token } = await owner(hookPath + '/webhook/rotate', 'POST', {})
    await owner(hookPath + '/webhook', 'POST', { input: 'first' }, 401)
    const started = await owner(
      hookPath + '/webhook',
      'POST',
      { input: 'first' },
      202,
      { Authorization: 'Bearer ' + token, ...headers },
    )
    for (let i = 0; i < 60; i++) {
      const result = await owner(hookPath + '/runs/' + started.runId)
      if (result.state === 'succeeded') break
      await pause(50)
    }
    assert.equal(
      (await owner(hookPath + '/runs/' + started.runId)).output,
      'first beta',
    )
    console.log(
      'PASS: auth, ownership, idempotency, approval, checkpoint resume and result',
    )
  } finally {
    await require('./dist/services/queue.service').closeQueues()
    await require('./dist/database/redis').getRedisClient()?.close()
    await require('mongoose').disconnect()
    await mongo.stop()
    if (redis.kill()) await once(redis, 'exit')
    await rm(directory, { recursive: true, force: true })
  }
}
test()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
