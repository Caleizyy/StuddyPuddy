import { OneTimeCodeModel, type CodePurpose } from '../models/oneTimeCode.js';

export function findCode(userId: string, purpose: CodePurpose) {
  return OneTimeCodeModel.findOne({ userId, purpose });
}

// Saves a new code in place of any earlier one and resets the number of tries
export async function saveCode(
  userId: string,
  purpose: CodePurpose,
  codeHash: string,
  expiresAt: Date,
  sentAt: Date,
) {
  await OneTimeCodeModel.findOneAndUpdate(
    { userId, purpose },
    { $set: { codeHash, expiresAt, sentAt, attempts: 0 } },
    { upsert: true },
  );
}

// Counts one try and returns the code as it is after counting. Counting first means that
// requests sent at the same moment cannot all slip in under the limit.
export function countAttempt(userId: string, purpose: CodePurpose) {
  return OneTimeCodeModel.findOneAndUpdate(
    { userId, purpose },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  );
}

export async function deleteCode(userId: string, purpose: CodePurpose) {
  await OneTimeCodeModel.deleteOne({ userId, purpose });
}

export async function deleteCodesForUser(userId: string) {
  await OneTimeCodeModel.deleteMany({ userId });
}
