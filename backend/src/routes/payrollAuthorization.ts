import { Router, Response } from 'express';
import { getConnection } from 'typeorm';
import { PayrollPermission, PayrollPermissionGrant } from '../entity/PayrollPermissionGrant';
import { authenticateJWT } from '../middleware/auth';
import {
  grantPayrollPermission,
  isPayrollPermission,
  PayrollAuthorizationError,
  requirePayrollPermission,
  revokePayrollPermission,
} from '../services/payrollAuthorization';

const router = Router();

function parsePositiveInteger(value: unknown): number | null {
  if (Array.isArray(value) || (typeof value !== 'string' && typeof value !== 'number')) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function sendAuthorizationError(res: Response, error: unknown) {
  if (error instanceof PayrollAuthorizationError) {
    return res.status(error.statusCode).json({ message: error.message, code: error.code });
  }
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
    return res.status(409).json({ message: 'Conflicting payroll permission change' });
  }
  console.error('[PAYROLL_AUTH] Permission operation failed', error);
  return res.status(500).json({ message: 'Payroll permission operation failed' });
}

router.get('/companies/:companyId/grants', authenticateJWT, async (req, res) => {
  const companyId = parsePositiveInteger(req.params.companyId);
  const actorUserId = parsePositiveInteger((req as any).user?.id);
  if (!companyId || !actorUserId) {
    return res.status(400).json({ message: 'Valid company ID is required' });
  }
  try {
    const grants = await getConnection().transaction(async manager => {
      await requirePayrollPermission(
        manager,
        actorUserId,
        companyId,
        PayrollPermission.MANAGE_PAYROLL_AUTHORIZATION,
      );
      return manager.getRepository(PayrollPermissionGrant).find({
        where: { companyId },
        order: { id: 'ASC' },
      });
    });
    return res.json({
      grants: grants.map(grant => ({
        id: grant.id,
        companyId: grant.companyId,
        userId: grant.userId,
        permission: grant.permission,
        grantedByUserId: grant.grantedByUserId,
        grantedAt: grant.grantedAt,
        version: grant.version,
        revokedAt: grant.revokedAt,
        revokedByUserId: grant.revokedByUserId,
        revocationReason: grant.revocationReason,
        grantReason: grant.grantReason,
      })),
    });
  } catch (error) {
    return sendAuthorizationError(res, error);
  }
});

router.post('/companies/:companyId/grants', authenticateJWT, async (req, res) => {
  const companyId = parsePositiveInteger(req.params.companyId);
  const actorUserId = parsePositiveInteger((req as any).user?.id);
  const targetUserId = parsePositiveInteger(req.body?.userId);
  const { permission, reason } = req.body ?? {};
  const idempotencyKey = req.get('Idempotency-Key');
  if (!companyId || !actorUserId || !targetUserId ||
      !isPayrollPermission(permission) ||
      typeof reason !== 'string' ||
      !idempotencyKey) {
    return res.status(400).json({
      message: 'Valid userId, permission, reason, and Idempotency-Key are required',
    });
  }
  try {
    const result = await grantPayrollPermission(
      actorUserId,
      companyId,
      targetUserId,
      permission,
      reason,
      idempotencyKey,
    );
    return res.status(result.created ? 201 : 200).json({
      grant: {
        id: result.grant.id,
        companyId: result.grant.companyId,
        userId: result.grant.userId,
        permission: result.grant.permission,
        grantedByUserId: result.grant.grantedByUserId,
        grantedAt: result.grant.grantedAt,
        version: result.grant.version,
      },
    });
  } catch (error) {
    return sendAuthorizationError(res, error);
  }
});

router.post('/companies/:companyId/grants/:grantId/revoke', authenticateJWT, async (req, res) => {
  const companyId = parsePositiveInteger(req.params.companyId);
  const grantId = parsePositiveInteger(req.params.grantId);
  const actorUserId = parsePositiveInteger((req as any).user?.id);
  const expectedVersion = parsePositiveInteger(req.body?.expectedVersion);
  const { reason } = req.body ?? {};
  const idempotencyKey = req.get('Idempotency-Key');
  if (!companyId || !grantId || !actorUserId || !expectedVersion ||
      typeof reason !== 'string' ||
      !idempotencyKey) {
    return res.status(400).json({
      message: 'Valid expectedVersion, reason, and Idempotency-Key are required',
    });
  }
  try {
    const result = await revokePayrollPermission(
      actorUserId,
      companyId,
      grantId,
      expectedVersion,
      reason,
      idempotencyKey,
    );
    return res.status(200).json({
      grant: {
        id: result.grant.id,
        companyId: result.grant.companyId,
        userId: result.grant.userId,
        permission: result.grant.permission,
        version: result.grant.version,
        revokedAt: result.grant.revokedAt,
        revokedByUserId: result.grant.revokedByUserId,
      },
    });
  } catch (error) {
    return sendAuthorizationError(res, error);
  }
});

export default router;
