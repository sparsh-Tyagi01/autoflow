import mongoose from 'mongoose'

const schema = new mongoose.Schema(
  {
    workflowId: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    version: { type: Number, required: true },
    definition: { type: mongoose.Schema.Types.Mixed, required: true },
    requestId: { type: String, required: true },
    state: {
      type: String,
      enum: [
        'queued',
        'running',
        'waiting',
        'cancelled',
        'failed',
        'succeeded',
      ],
      default: 'queued',
    },
    cursor: String,
    output: { type: String, default: '' },
    attempts: { type: Number, default: 0 },
    steps: [
      new mongoose.Schema(
        {
          label: String,
          type: String,
          durationMs: Number,
          output: String,
          at: Date,
        },
        { _id: false },
      ),
    ],
  },
  { timestamps: true },
)
schema.index({ workflowId: 1, requestId: 1 }, { unique: true })
schema.index({ userId: 1, workflowId: 1, createdAt: -1 })
export const Run = mongoose.model('Run', schema)
