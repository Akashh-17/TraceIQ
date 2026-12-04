import express, { Application } from "express";
import helmet from "helmet";
import cors from "cors";
import { env, isDev } from "./config/env";
import { logger } from "./config/logger";
import { prisma } from "./config/prisma";
import healthRouter from "./routes/health";
import eventsRouter from "./routes/events.route";     
import dashboardRouter from "./routes/dashboard.route";
import authRouter from "./routes/auth.routes";
import investigationRoutes from './routes/investigation.routes';
import { investigationRepository } from './models/investigation.repository';
import detectionRoutes from './routes/detection.routes';
import rulesRoutes from './routes/rules.routes';
import incidentRoutes from './routes/incident.routes';
import riskRoutes from './routes/risk.routes';
import actorsRoutes from './routes/actors.routes';
import usersRoutes from './routes/users.routes';
import apiKeysRoutes from './routes/apikeys.routes';
import webhookRoutes from './routes/webhook.routes';
import workspaceRoutes from './routes/workspace.routes';
import { notFoundHandler, globalErrorHandler } from "./middlewares/errorHandler";
import cookieParser from "cookie-parser";

const app: Application = express();

// Behind a reverse proxy the TCP connection comes from the proxy, not the user. Without
// this, every user would share the proxy's IP and therefore one login rate limit.
if (env.trustProxyHops > 0) app.set("trust proxy", env.trustProxyHops);

// Secure HTTP headers
app.use(helmet());

// CORS_ORIGIN may list several origins, comma-separated.
const allowedOrigins = env.corsOrigin.split(",").map(o => o.trim());
const isLocalOrigin = (origin: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

app.use(cors({
  origin: (origin, callback) => {
    // No Origin header = not a browser request (curl, services ingesting events), so CORS doesn't apply.
    // In development any local port is accepted, so the frontend on another port doesn't break login.
    const allowed = !origin || allowedOrigins.includes(origin) || (isDev && isLocalOrigin(origin));
    callback(null, allowed);
  },
  credentials: true,
}));

// A batch of 500 events is bigger than the default 100 KB body limit, so only the batch
// route gets a larger one. It runs first; the general parser below then sees the body
// is already parsed and skips it.
app.use("/api/v1/events/batch", express.json({ limit: "2mb" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/", healthRouter);
app.use("/api/v1/events",    eventsRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/auth",      authRouter);
app.use('/api/v1/ai/investigate', investigationRoutes);
app.use('/api/v1/detections', detectionRoutes);
app.use('/api/v1/rules', rulesRoutes);
app.use('/api/v1/incidents', incidentRoutes);
app.use('/api/v1/risk', riskRoutes);
app.use('/api/v1/actors', actorsRoutes);
app.use('/api/v1/users', usersRoutes);
app.use('/api/v1/api-keys', apiKeysRoutes);
app.use('/api/v1/webhooks', webhookRoutes);
app.use('/api/v1/workspace', workspaceRoutes);

app.use(notFoundHandler);
app.use(globalErrorHandler);

const server = app.listen(env.port, () => {
  logger.info(
    { port: env.port, env: env.nodeEnv },
    'Server running successfully'
  );
  // An investigation that was running when the server last stopped will never finish.
  investigationRepository.failStale(10 * 60_000).catch(err => logger.warn({ err }, 'Could not clean up stale investigations'));
});

// Graceful shutdown — on SIGTERM (Docker/K8s stop) or SIGINT (Ctrl+C):
// 1. Stop accepting new connections
// 2. Wait for in-flight requests to finish
// 3. Disconnect Prisma (closes the PG connection pool)
// 4. Exit cleanly
async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutdown signal received, closing server...');
  server.close(async () => {
    try {
      await prisma.$disconnect();
      logger.info('Prisma disconnected. Exiting.');
    } catch (err) {
      logger.error({ err }, 'Error during Prisma disconnect');
    } finally {
      process.exit(0);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));

export default app;
