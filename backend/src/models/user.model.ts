import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    sessionVersion: { type: Number, default: 0 },
    name: {
      type: String,
      required: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
    },

    password: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
)

export const User = mongoose.model(
  'User',
  userSchema
)