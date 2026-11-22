// Loaded before every test file (see the "test" script in package.json).
// src/config/env.ts refuses to start without these variables. Unit tests never
// connect to a database or Redis, so placeholder values are enough.
process.env['DATABASE_URL'] ??= 'postgresql://test:test@localhost:5432/test';
process.env['REDIS_URL'] ??= 'redis://localhost:6379';
process.env['ACCESS_TOKEN_SECRET'] ??= 'test-access-secret';
process.env['REFRESH_TOKEN_SECRET'] ??= 'test-refresh-secret';
process.env['NODE_ENV'] ??= 'test';
