import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

// Never allow a weak static secret in production; generate ephemeral runtime secret only in dev/test
const resolvedJwtSecret =
  process.env.JWT_SECRET && process.env.JWT_SECRET !== 'CHANGE_ME_TO_A_STRONG_64_CHAR_RANDOM_SECRET'
    ? process.env.JWT_SECRET
    : nodeEnv === 'production'
      ? (() => {
          throw new Error('FATAL: JWT_SECRET environment variable must be set in production.');
        })()
      : crypto.createHash('sha256').update(`draincast-dev-ephemeral-${process.cwd()}`).digest('hex');

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 5000),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/draincast_ai',
  useInMemoryDb:
    process.env.USE_IN_MEMORY_DB === 'true' ||
    nodeEnv === 'test' ||
    (!process.env.MONGODB_URI && nodeEnv !== 'production'),
  jwtSecret: resolvedJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 500),
  iotRateLimitMaxRequests: Number(process.env.IOT_RATE_LIMIT_MAX_REQUESTS || 120),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads'),
  maxUploadSizeMb: Number(process.env.MAX_UPLOAD_SIZE_MB || 5),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  aiServiceTimeoutMs: Number(process.env.AI_SERVICE_TIMEOUT_MS || 8000),
  enableDemoMode: process.env.ENABLE_DEMO_MODE !== 'false',
};
