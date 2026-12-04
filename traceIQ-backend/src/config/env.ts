import dotenv from "dotenv"; //package to read env variables

// Load variables from .env into process.env
dotenv.config();

// Returns the env variable if present, otherwise stops the app
function requireEnv(key: string): string {
  const value = process.env[key];

  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }

  return value;
}

// Centralized and typed application configuration
export const env = {
  // Server configuration
  port: parseInt(process.env["PORT"] ?? "3000", 10),
  nodeEnv: (process.env["NODE_ENV"] ?? "development") as
    | "development"
    | "production"
    | "test",

  // Required services (app won't start if any are missing)
  databaseUrl: requireEnv("DATABASE_URL"),
  redisUrl:    requireEnv("REDIS_URL"),

  // Authentication
  accessTokenSecret: requireEnv("ACCESS_TOKEN_SECRET"),
  refreshTokenSecret: requireEnv("REFRESH_TOKEN_SECRET"),
  
  // AI — Google Gemini. Optional: without a key the app runs, but AI investigation
  // and semantic search are disabled. "gemini-flash-lite-latest" is an alias that tracks
  // Google's current Flash-Lite model (doesn't break when pinned versions are retired), and
  // on the free tier it was the only model both fast and not overloaded/rate-limited.
  googleApiKey:         process.env["GOOGLE_API_KEY"],
  geminiChatModel:      process.env["GEMINI_CHAT_MODEL"] ?? "gemini-flash-lite-latest",
  geminiEmbeddingModel: process.env["GEMINI_EMBEDDING_MODEL"] ?? "gemini-embedding-001",

  // CORS — the origin the frontend is served from
  corsOrigin: process.env["CORS_ORIGIN"] ?? "http://localhost:5173",

  // How many reverse proxies sit in front of the API. Express then reads the client IP
  // from X-Forwarded-For, which rate limits and logs depend on. 0 = no proxy (local dev).
  // Never set it higher than the real number of hops, or clients can fake their IP.
  trustProxyHops: parseInt(process.env["TRUST_PROXY_HOPS"] ?? "0", 10),

  // Optional: the email of the shared, public demo account. That account cannot change
  // its own password or sign everyone out, so one visitor can't lock the others out.
  demoUserEmail: process.env["DEMO_USER_EMAIL"],

  // Ingestion — customers may send events that happened in the past (occurred_at),
  // e.g. when replaying history or flushing a buffer. Older than this is rejected.
  maxEventAgeDays: parseInt(process.env["MAX_EVENT_AGE_DAYS"] ?? "90", 10),

  // Only events that are at most this old when the worker processes them get a Gemini
  // embedding — i.e. live traffic. A historical import is not embedded: the free tier
  // can't embed tens of thousands of events, and semantic search looks at recent events.
  embedMaxAgeMinutes: parseInt(process.env["EMBED_MAX_AGE_MINUTES"] ?? "60", 10),

  // Backpressure: when this many events are already waiting in the queue, ingestion
  // answers 503 + Retry-After so senders slow down instead of filling up Redis.
  maxQueueBacklog: parseInt(process.env["MAX_QUEUE_BACKLOG"] ?? "20000", 10),

  // How many events the worker processes in parallel.
  workerConcurrency: parseInt(process.env["WORKER_CONCURRENCY"] ?? "5", 10),

  // Webhooks may only target public internet addresses (SSRF protection).
  // Set to "true" only on a developer machine, to test with a local receiver.
  allowPrivateWebhookUrls: process.env["ALLOW_PRIVATE_WEBHOOK_URLS"] === "true",
} as const;

// Helper flags for environment-specific logic
export const isDev = env.nodeEnv === "development";
export const isProd = env.nodeEnv === "production";