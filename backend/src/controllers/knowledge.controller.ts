import { Response } from 'express'

import path from 'path'

import fs from 'fs'

import { ai } from '../services/providers'
import { Agent } from '../models/agent.model'

import { Upload } from '../models/upload.model'

import { AuthRequest } from '../middleware/auth.middleware'

import { documentIngestionQueue } from '../services/queue.service'

const UPLOAD_DIR =
  process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads')

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })
}

function publicUpload(upload: { toObject: () => Record<string, unknown> }) {
  const { path: _path, ...metadata } = upload.toObject()
  return metadata
}

export async function uploadFile(req: AuthRequest, res: Response) {
  let created = false
  try {
    if (!req.file) {
      return res.status(400).json({
        message: 'No file uploaded',
      })
    }

    if (
      req.body.agentId &&
      (typeof req.body.agentId !== 'string' ||
        !/^[a-f0-9]{24}$/.test(req.body.agentId) ||
        !(await Agent.exists({ _id: req.body.agentId, userId: req.userId })))
    ) {
      await fs.promises.unlink(req.file.path).catch(() => {})
      return res.sendStatus(404)
    }
    const upload = await Upload.create({
      userId: req.userId,
      filename: req.file.filename,
      originalName: path.basename(req.file.originalname),
      mimeType: req.file.mimetype,
      size: req.file.size,
      path: req.file.path,
      status: 'processing',
      agentId: req.body.agentId || null,
    })
    created = true

    await enqueue(upload.id, upload.path, upload.originalName, req.userId!)
    console.log(
      `[HTTP Controller] Enqueued ingestion task for file: ${upload.originalName}`,
    )

    return res.status(201).json(publicUpload(upload))
  } catch (error) {
    if (!created && req.file?.path) {
      await fs.promises.unlink(req.file.path).catch(() => {})
    }
    console.error('Knowledge operation failed')

    return res.status(500).json({
      message: 'Upload failed',
    })
  }
}

export async function getUploads(req: AuthRequest, res: Response) {
  try {
    const uploads = await Upload.find({
      userId: req.userId,
    }).sort({ createdAt: -1 })

    return res.json(uploads.map(publicUpload))
  } catch (error) {
    console.error('Knowledge operation failed')

    return res.status(500).json({
      message: 'Failed to fetch uploads',
    })
  }
}

export async function deleteUpload(req: AuthRequest, res: Response) {
  try {
    const upload = await Upload.findOne({
      _id: req.params.id,
      userId: req.userId,
    })

    if (!upload) {
      return res.status(404).json({
        message: 'Upload not found',
      })
    }

    if (upload.status === 'processing') {
      return res
        .status(409)
        .json({ message: 'Wait for processing to finish before deleting' })
    }
    await ai.delete('/rag/' + req.userId + '/' + upload.id)
    await upload.deleteOne()
    if (fs.existsSync(upload.path)) {
      fs.unlinkSync(upload.path)
    }

    return res.json({
      message: 'Upload deleted',
    })
  } catch (error) {
    console.error('Knowledge operation failed')

    return res.status(500).json({
      message: 'Failed to delete upload',
    })
  }
}

async function enqueue(
  uploadId: string,
  filePath: string,
  originalName: string,
  userId: string,
) {
  try {
    await documentIngestionQueue.add(
      'ingest-' + uploadId,
      { uploadId, filePath, originalName, userId },
      { removeOnComplete: 100, removeOnFail: 100 },
    )
  } catch (error) {
    await Upload.updateOne(
      { _id: uploadId, userId, status: 'processing' },
      { status: 'failed' },
    )
    throw error
  }
}

export async function reindex(req: AuthRequest, res: Response) {
  if (typeof req.params.id !== 'string' || !/^[a-f0-9]{24}$/.test(req.params.id)) {
    return res.sendStatus(404)
  }
  const upload = await Upload.findOneAndUpdate(
    {
      _id: req.params.id,
      userId: req.userId,
      status: { $in: ['ready', 'failed'] },
    },
    { status: 'processing' },
    { returnDocument: 'after' },
  )
  if (!upload) return res.sendStatus(404)
  await enqueue(upload.id, upload.path, upload.originalName, req.userId!)
  res.status(202).json(publicUpload(upload))
}

export async function preview(req: AuthRequest, res: Response) {
  if (typeof req.params.id !== 'string' || !/^[a-f0-9]{24}$/.test(req.params.id)) {
    return res.sendStatus(404)
  }
  const upload = await Upload.findOne({
    _id: req.params.id,
    userId: req.userId,
    status: 'ready',
  })
  if (!upload) return res.sendStatus(404)
  const response = await ai.get(
    '/rag/' + req.userId + '/' + upload.id + '/preview',
  )
  res.json(response.data)
}
