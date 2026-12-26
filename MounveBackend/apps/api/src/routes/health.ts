import { Hono } from 'hono';
import { prisma } from '@mounve/db';

export const healthRoutes = new Hono();

healthRoutes.get('/', async (c) => {
  const checks: Record<string, string> = {};
  let healthy = true;

  // Database check
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'healthy';
  } catch {
    checks.database = 'unhealthy';
    healthy = false;
  }

  // Memory check
  const memUsage = process.memoryUsage();
  const memMB = Math.round(memUsage.heapUsed / 1024 / 1024);
  checks.memory = `${memMB}MB`;
  if (memMB > 512) {
    checks.memoryWarning = 'high';
    healthy = false;
  }

  // Uptime
  checks.uptime = `${Math.round(process.uptime())}s`;

  return c.json({
    status: healthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    checks,
  }, healthy ? 200 : 503);
});
