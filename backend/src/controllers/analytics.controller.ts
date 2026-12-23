import { Types } from 'mongoose'
import { Response } from 'express'

import { Analytics } from '../models/analytics.model'

import { AuthRequest } from '../middleware/auth.middleware'

import { Conversation } from '../models/conversation.model'

import { Agent } from '../models/agent.model'

export async function getDashboardStats(req: AuthRequest, res: Response) {
  try {
    const userId = new Types.ObjectId(req.userId)

    const [totalConversations, totalAgents, analyticsRecords, totals] =
      await Promise.all([
        Conversation.countDocuments({ userId }),
        Agent.countDocuments({ userId }),
        Analytics.find({ userId }).sort({ createdAt: -1 }).limit(20),
        Analytics.aggregate([
          { $match: { userId } },
          {
            $group: {
              _id: null,
              totalTokens: { $sum: '$tokensUsed.total' },
              totalCost: { $sum: '$cost' },
              avgLatency: { $avg: '$latencyMs' },
            },
          },
        ]),
      ])
    const { totalTokens = 0, totalCost = 0, avgLatency = 0 } = totals[0] ?? {}

    // Token usage over last 7 days
    const sevenDaysAgo = new Date()
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    const dailyUsage = await Analytics.aggregate([
      {
        $match: {
          userId,
          createdAt: { $gte: sevenDaysAgo },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          tokens: { $sum: '$tokensUsed.total' },
          requests: { $sum: 1 },
          cost: { $sum: '$cost' },
        },
      },
      { $sort: { _id: 1 } },
    ])

    // Tool usage breakdown
    const toolUsage = await Analytics.aggregate([
      {
        $match: {
          userId,
          type: 'tool',
          toolName: { $exists: true },
        },
      },
      {
        $group: {
          _id: '$toolName',
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ])

    return res.json({
      totalConversations,
      totalAgents,
      totalTokens,
      totalCost: Math.round(totalCost * 100) / 100,
      avgLatency: Math.round(avgLatency),
      dailyUsage,
      toolUsage,
      recentActivity: analyticsRecords,
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to fetch analytics',
    })
  }
}

export async function getAnalyticsHistory(req: AuthRequest, res: Response) {
  try {
    const allowedTypes = ['chat', 'agent', 'workflow', 'rag', 'tool'] as const
    type AnalyticsType = (typeof allowedTypes)[number]
    const rawType = typeof req.query.type === 'string' ? req.query.type : ''
    const type = allowedTypes.includes(rawType as AnalyticsType)
      ? (rawType as AnalyticsType)
      : undefined
    const rawLimit = Number.parseInt(String(req.query.limit ?? '50'), 10)
    const rawOffset = Number.parseInt(String(req.query.offset ?? '0'), 10)
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50
    const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0

    const filter: { userId: string; type?: AnalyticsType } = { userId: req.userId! }
    if (type) filter.type = type

    const records = await Analytics.find(filter)
      .sort({ createdAt: -1 })
      .skip(offset)
      .limit(limit)

    const total = await Analytics.countDocuments(filter)

    return res.json({
      records,
      total,
    })
  } catch (error) {
    console.error(error)

    return res.status(500).json({
      message: 'Failed to fetch analytics history',
    })
  }
}
