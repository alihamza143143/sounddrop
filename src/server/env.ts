export interface JobMessage {
  id: string;
}

/** Bindings and secrets this app uses (see wrangler.jsonc). */
export interface AppEnv {
  /** WAV clips, key `drops/<id>.wav`, metadata { size }. */
  AUDIO: KVNamespace;
  JOBS: Queue<JobMessage>;
  DATABASE_URL: string;
  IP_SALT: string;
  UPLOADS_PER_HOUR: string;
  UPLOADS_PER_DAY: string;
}
