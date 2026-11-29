import { AppError } from './AppError.js';

const MESSAGE = 'That code is wrong or has expired. Check it, or ask for a new one.';

// One error for every way a code can fail (wrong, expired, used up, unknown address), so the
// answer never shows which of them it was
export const invalidCodeError = () =>
  new AppError(400, 'CODE_INVALID', MESSAGE, [{ field: 'code', message: MESSAGE }]);
