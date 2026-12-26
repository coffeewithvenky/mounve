import pino from 'pino';

export const log = pino({
  level: process.env.LOG_LEVEL || 'info',
  // pino resolves 'pino-pretty' via require.resolve when this transport is
  // built (in a worker thread, at first log call) — if it's ever missing
  // wherever NODE_ENV=development actually runs, this throws and kills the
  // process instead of just logging plainly. Keep it installed as a
  // devDependency of this package (never needed when NODE_ENV=production,
  // so it doesn't belong in dependencies) rather than trimming it away if
  // apps/api's Docker image build is ever slimmed with --omit=dev.
  transport: process.env.NODE_ENV === 'development' ? {
    target: 'pino-pretty',
    options: { colorize: true },
  } : undefined,
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'passwordHash', 'token'],
    censor: '[REDACTED]',
  },
  serializers: {
    err: pino.stdSerializers.err,
  },
});
