import { Router, Request, Response } from 'express';
import { authenticateJWT } from '../middleware/auth';
import { PayrollAuthorizationError } from '../services/payrollAuthorization';
import {
  changePayrollEligibility,
  getPayrollEligibilityHistory,
  listPayrollEligibility,
  PayrollEligibilityError,
  previewEligiblePayrollPopulation,
  reconcileInactivePayrollPopulation,
} from '../services/payrollEligibility';

const router = Router();

function positiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function actorIdFromRequest(req: Request): number | undefined {
  const rawId = (req as Request & { user?: { id?: number } }).user?.id;
  return typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId > 0
    ? rawId
    : undefined;
}

function respondError(res: Response, error: unknown): void {
  if (error instanceof PayrollEligibilityError || error instanceof PayrollAuthorizationError) {
    res.status(error.statusCode).json({ message: error.message, code: error.code });
    return;
  }
  console.error('Payroll eligibility request failed:', error);
  res.status(500).json({ message: 'Payroll eligibility request failed' });
}

router.get('/companies/:companyId/eligibility', authenticateJWT, async (req, res) => {
  const companyId = positiveId(req.params.companyId);
  const actorId = actorIdFromRequest(req);
  if (!companyId || !actorId) {
    return res.status(400).json({ message: 'A valid company ID is required' });
  }
  try {
    const employees = await listPayrollEligibility(actorId, companyId);
    return res.json({ employees, count: employees.length });
  } catch (error) {
    return respondError(res, error);
  }
});

router.get('/companies/:companyId/eligibility/preview', authenticateJWT, async (req, res) => {
  const companyId = positiveId(req.params.companyId);
  const actorId = actorIdFromRequest(req);
  if (!companyId || !actorId) {
    return res.status(400).json({ message: 'A valid company ID is required' });
  }
  try {
    const preview = await previewEligiblePayrollPopulation(actorId, companyId);
    return res.json(preview);
  } catch (error) {
    return respondError(res, error);
  }
});

router.get(
  '/companies/:companyId/eligibility/:employeeId/history',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const employeeId = positiveId(req.params.employeeId);
    const actorId = actorIdFromRequest(req);
    if (!companyId || !employeeId || !actorId) {
      return res.status(400).json({ message: 'Valid company and employee IDs are required' });
    }
    try {
      const history = await getPayrollEligibilityHistory(actorId, companyId, employeeId);
      return res.json({ history, count: history.length });
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.put(
  '/companies/:companyId/eligibility/:employeeId',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const employeeId = positiveId(req.params.employeeId);
    const actorId = actorIdFromRequest(req);
    const { state, expectedVersion, reason } = req.body ?? {};
    const idempotencyKey = req.get('Idempotency-Key');
    if (!companyId || !employeeId || !actorId) {
      return res.status(400).json({ message: 'Valid company and employee IDs are required' });
    }
    if (!idempotencyKey) {
      return res.status(400).json({ message: 'Idempotency-Key header is required' });
    }
    try {
      const result = await changePayrollEligibility(
        actorId,
        companyId,
        employeeId,
        state,
        expectedVersion,
        reason,
        idempotencyKey,
      );
      return res.status(result.created ? 201 : 200).json(result);
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.post(
  '/runs/:payrollRunId/population/:employeeId/reconcile',
  authenticateJWT,
  async (req, res) => {
    const payrollRunId = positiveId(req.params.payrollRunId);
    const employeeId = positiveId(req.params.employeeId);
    const actorId = actorIdFromRequest(req);
    const { expectedVersion, reason } = req.body ?? {};
    const idempotencyKey = req.get('Idempotency-Key');
    if (!payrollRunId || !employeeId || !actorId) {
      return res.status(400).json({ message: 'Valid payroll run and employee IDs are required' });
    }
    if (!idempotencyKey) {
      return res.status(400).json({ message: 'Idempotency-Key header is required' });
    }
    try {
      const result = await reconcileInactivePayrollPopulation(
        actorId,
        payrollRunId,
        employeeId,
        expectedVersion,
        reason,
        idempotencyKey,
      );
      return res.status(result.created ? 201 : 200).json(result);
    } catch (error) {
      return respondError(res, error);
    }
  },
);

export default router;
