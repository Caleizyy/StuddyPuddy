import { Schema, model } from 'mongoose';

export const CODE_PURPOSES = ['verify_email', 'reset_password'] as const;
export type CodePurpose = (typeof CODE_PURPOSES)[number];

// A short code sent by email. Only a keyed hash of it is stored, never the code itself.
// There is at most one per user and purpose; asking for a new code replaces the old one.
const oneTimeCodeSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  purpose: { type: String, enum: CODE_PURPOSES, required: true },
  codeHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  sentAt: { type: Date, required: true },
});

oneTimeCodeSchema.index({ userId: 1, purpose: 1 }, { unique: true });
// MongoDB removes the document once expiresAt has passed
oneTimeCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OneTimeCodeModel = model('OneTimeCode', oneTimeCodeSchema);
