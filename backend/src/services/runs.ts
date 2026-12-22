import { emitNotification } from '../socket/socket'
import axios from 'axios'
import { Analytics } from '../models/analytics.model'
import { Run } from '../models/run.model'
import { Workflow } from '../models/workflow.model'
import { compileGraph, nextStep, Step } from './graph'
import { ai, resolveProvider, Credential, unseal } from './providers'

export async function createRun(
  workflow: InstanceType<typeof Workflow>,
  requestId: string,
  input = '',
) {
  const definition = {
    nodes: workflow.nodes.toObject(),
    edges: workflow.edges.toObject(),
  }
  const graph = compileGraph(definition)
  return Run.findOneAndUpdate(
    { workflowId: workflow._id, requestId },
    {
      $setOnInsert: {
        userId: workflow.userId,
        output: input,
        definition,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: workflow.__v ?? 0,
        cursor: graph.start,
      },
    },
    {
      upsert: true,
      returnDocument: 'after',
      timestamps: false,
      setDefaultsOnInsert: true,
    },
  )
}

async function execute(
  step: Step,
  userId: string,
  input: string,
  deliveryId: string,
): Promise<string> {
  switch (step.type) {
    case 'transform':
      return step.config.template
        .split('{{input}}')
        .reduce((result, part) => (result + input + part).slice(0, 64000))
    case 'api': {
      // The operator chooses exact destinations. Workflow authors select a name.
      const endpoints = JSON.parse(process.env.WORKFLOW_ENDPOINTS || '{}')
      if (
        !Object.prototype.hasOwnProperty.call(
          endpoints,
          step.config.destination,
        )
      )
        throw new Error('Unknown destination')
      const target = new URL(endpoints[step.config.destination])
      if (target.protocol !== 'https:' || target.username || target.password)
        throw new Error('Invalid destination')
      const response = await axios.post(
        target.href,
        { input },
        {
          timeout: 15000,
          maxRedirects: 0,
          maxContentLength: 256000,
          headers: { 'Idempotency-Key': deliveryId },
        },
      )
      return JSON.stringify(response.data)
    }
    case 'email': {
      const credential = await Credential.findOne({
        userId,
        provider: 'resend',
      }).select('+encrypted')
      if (!credential) throw new Error('Connect Resend')
      const token = unseal(userId, 'resend', credential.encrypted)
      const response = await axios.post(
        'https://api.resend.com/emails',
        { ...step.config, text: input },
        {
          headers: {
            Authorization: 'Bearer ' + token,
            'Idempotency-Key': deliveryId,
          },
          maxRedirects: 0,
          timeout: 15000,
          maxContentLength: 16384,
        },
      )
      return JSON.stringify({ id: response.data.id })
    }
    case 'github': {
      const response = await axios.get(
        'https://api.github.com/repos/' + step.config.repo,
        {
          timeout: 10000,
          maxRedirects: 0,
          maxContentLength: 256000,
        },
      )
      const { full_name, description, stargazers_count, open_issues_count } =
        response.data
      return JSON.stringify({
        full_name,
        description,
        stargazers_count,
        open_issues_count,
      })
    }
    case 'knowledge': {
      const result = await ai.post('/rag/search', {
        user_id: userId,
        query: step.config.query,
      })
      return result.data.context
    }
    case 'ai': {
      const config = step.config
      const provider = await resolveProvider(
        userId,
        config.provider,
        config.model,
      )
      const started = Date.now()
      const result = await ai.post('/agents/run', {
        ...provider,
        user_id: userId,
        message: config.prompt + '\nContext: ' + input.slice(0, 47000),
        temperature: config.temperature,
        system_prompt: config.systemPrompt,
      })
      if (!result.data.response) throw new Error('Empty response')
      await Analytics.create({
        userId,
        type: 'agent',
        model: provider.model,
        tokensUsed: result.data.usage,
        latencyMs: Date.now() - started,
      }).catch(() => console.warn('Agent usage record failed'))
      return result.data.response
    }
    case 'delay':
      await new Promise((resolve) => setTimeout(resolve, step.config.duration))
      return input
    default:
      return input
  }
}

export async function executeRun(id: string) {
  const run = await Run.findOneAndUpdate(
    { _id: id, state: 'queued' },
    {
      $set: { state: 'running' },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' },
  )
  if (!run) return
  const notify = (message: string, type: string) =>
    emitNotification(String(run.userId), { title: 'Workflow', message, type })
  const lease = { _id: id, state: 'running' as const, attempts: run.attempts }
  try {
    const graph = compileGraph(run.definition)
    let cursor = run.cursor
    let output = run.output
    while (cursor) {
      const step = graph.steps.get(cursor)
      if (!step) throw new Error('Invalid cursor')
      if (!(await Run.exists(lease))) return
      const started = Date.now()
      output = (
        await execute(
          step,
          run.userId.toString(),
          output,
          run.id + '-' + Buffer.from(step.id).toString('base64url'),
        )
      ).slice(0, 64000)
      cursor = nextStep(graph, step, output)
      const waiting = step.type === 'approval'
      const saved = await Run.updateOne(lease, {
        $set: { cursor, output, state: waiting ? 'waiting' : 'running' },
        $push: {
          steps: {
            label: step.label,
            type: step.type,
            output,
            at: new Date(),
            durationMs: Date.now() - started,
          },
        },
      })
      if (!saved.matchedCount) return
      await Analytics.create({
        userId: run.userId,
        type: 'workflow',
        latencyMs: Date.now() - started,
        metadata: { step: step.type, runId: id },
      }).catch(() => console.warn('Step record failed'))
      if (waiting) return notify('A run needs your approval.', 'info')
    }
    const finished = await Run.updateOne(lease, { state: 'succeeded' })
    if (finished.matchedCount) {
      notify('Run completed.', 'success')
      await Workflow.updateOne(
        { _id: run.workflowId, userId: run.userId },
        {
          lastRunAt: new Date(),
          lastRunStatus: 'succeeded',
          lastOutput: output,
          $inc: { runCount: 1 },
        },
      )
    }
  } catch {
    const failed = await Run.updateOne(lease, { state: 'failed' })
    if (failed.matchedCount) {
      notify('Run failed. Review the run history.', 'error')
      await Analytics.create({
        userId: run.userId,
        type: 'workflow',
        success: false,
        metadata: { runId: id },
      }).catch(() => console.warn('Failure record failed'))
    }
    throw new Error('Workflow step failed')
  }
}
