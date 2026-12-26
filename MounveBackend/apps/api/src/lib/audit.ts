import { prisma, Prisma } from '@mounve/db';
import { log } from './logger';

interface AuditParams {
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  details?: Record<string, unknown>;
  ipAddress: string;
  userAgent: string;
}

export async function createAuditLog(params: AuditParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: { ...params, details: params.details as Prisma.InputJsonValue },
    });
  } catch (err) {
    log.error({ err, ...params }, 'Failed to create audit log');
  }
}
