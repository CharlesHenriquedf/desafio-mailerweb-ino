import { ApiError } from "./api-error";

const technicalMessagePatterns = [
  /^failed to fetch$/i,
  /^request failed with status \d+\.?$/i,
  /value is not a valid email address/i,
  /u\+000a/i,
] as const;

function isTechnicalMessage(message: string) {
  return technicalMessagePatterns.some((pattern) => pattern.test(message));
}

export function readUserFacingErrorMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    return error.detail.trim() && !isTechnicalMessage(error.detail) ? error.detail : fallback;
  }

  if (error instanceof Error) {
    return error.message.trim() && !isTechnicalMessage(error.message) ? error.message : fallback;
  }

  return fallback;
}
