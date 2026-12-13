export const MAX_CLIP_SECONDS = 30;
/** Small tolerance for encoder rounding. */
export const MAX_CLIP_MS = MAX_CLIP_SECONDS * 1000 + 500;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
/** Biggest file the browser will try to decode (decoding needs memory). */
export const MAX_INPUT_BYTES = 60 * 1024 * 1024;
export const TARGET_SAMPLE_RATE = 22050;
export const PEAK_COUNT = 200;
export const RETENTION_DAYS = 7;
export const MAX_TITLE_LENGTH = 80;
export const RETENTION_SECONDS = RETENTION_DAYS * 24 * 60 * 60;
