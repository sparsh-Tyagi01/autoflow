import mongoose from 'mongoose'

const agentSchema = new mongoose.Schema(
  {
    revisions: { type: [mongoose.Schema.Types.Mixed], select: false, default: [] },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    name: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: '',
    },

    systemPrompt: {
      type: String,
      default: 'You are a helpful AI assistant.',
    },

    provider: String,
    model: { type: String, required: true },
    temperature: {
      type: Number,
      default: 0.7,
      min: 0,
      max: 2,
    },

    maxTokens: {
      type: Number,
      default: 4096,
    },

    tools: {
      type: [String],
      default: [],
    },

    memoryEnabled: {
      type: Boolean,
      default: true,
    },

    ragEnabled: {
      type: Boolean,
      default: false,
    },

    knowledgeBases: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Upload',
      },
    ],

    status: {
      type: String,
      enum: ['active', 'inactive', 'draft'],
      default: 'active',
    },

    avatar: {
      type: String,
      default: '',
    },

    color: {
      type: String,
      default: '#6366f1',
    },
  },
  {
    timestamps: true,
  }
)

agentSchema.index({ userId: 1 })

export const Agent = mongoose.model('Agent', agentSchema)
