import express from 'express'

import multer from 'multer'

import path from 'path'

import crypto from 'crypto'

import {
  uploadFile, reindex, preview,
  getUploads,
  deleteUpload,
} from '../controllers/knowledge.controller'

import { protect } from '../middleware/auth.middleware'

const storage = multer.diskStorage({
  destination: process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads'),
  filename: (req, file, cb) => {
    const safeName = path
      .basename(file.originalname)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
    const uniqueName = `${crypto.randomUUID()}-${safeName}`
    cb(null, uniqueName)
  },
})

const allowedTypes = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/x-markdown',
]
const allowedExtensions = ['.pdf', '.docx', '.txt', '.md']

const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    const mimeOk = allowedTypes.includes(file.mimetype) || file.mimetype === ''
    if (allowedExtensions.includes(ext) && mimeOk) {
      cb(null, true)
    } else {
      const error = new Error('File type not supported') as Error & { status?: number }
      error.status = 415
      cb(error)
    }
  },
})

const router = express.Router()

router.use(protect)

router.post('/', upload.single('file'), uploadFile)

router.post('/:id/reindex', reindex)
router.get('/:id/preview',preview)
router.get('/', getUploads)

router.delete('/:id', deleteUpload)

export default router
