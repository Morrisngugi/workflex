import { Router } from 'express';
import { authenticateJWT } from '../middleware/auth';
import {
  getPayrollWorkflowExecution,
  reassignPayrollWorkflowStage,
  startPayrollWorkflowExecution,
  submitPayrollWorkflowCorrection,
  submitPayrollWorkflowDecision,
  PayrollWorkflowExecutionError,
} from '../services/payrollWorkflowExecution';
import { PayrollWorkflowDecisionType } from '../entity/PayrollWorkflowExecutionDecision';
import { PayrollAuthorizationError } from '../services/payrollAuthorization';

const router = Router();

function positiveId(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function actorId(req: any): number | undefined {
  const id = req.user?.id;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function idempotencyKey(req: any): string | undefined {
  const value = req.header?.('Idempotency-Key') ?? req.headers?.['idempotency-key'];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function respondError(res: any, error: unknown): void {
  if (error instanceof PayrollWorkflowExecutionError ||
      error instanceof PayrollAuthorizationError) {
    res.status(error.statusCode).json({
      message: error.message,
      code: error.code,
    });
    return;
  }
  if (typeof error === 'object' && error !== null && 'code' in error &&
      ((error as any).code === '23505' || (error as any).code === '23514')) {
    res.status(409).json({
      message: 'Workflow execution conflicts with append-only integrity constraints',
      code: 'WORKFLOW_INTEGRITY_CONFLICT',
    });
    return;
  }
  console.error('[PAYROLL_WORKFLOW_EXECUTION] Request failed', error);
  res.status(500).json({ message: 'Payroll workflow execution request failed' });
}

router.get('/runs/:payrollRunId/execution', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const actorUserId = actorId(req);
  if (!payrollRunId || !actorUserId) {
    return res.status(400).json({ message: 'Valid payroll run ID is required' });
  }
  try {
    return res.json({ execution: await getPayrollWorkflowExecution(actorUserId, payrollRunId) });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post('/runs/:payrollRunId/execution/start', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const actorUserId = actorId(req);
  const key = idempotencyKey(req);
  if (!payrollRunId || !actorUserId || !key) {
    return res.status(400).json({ message: 'Valid payroll run and Idempotency-Key are required' });
  }
  try {
    return res.status(201).json({
      execution: await startPayrollWorkflowExecution(actorUserId, payrollRunId, key),
    });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post('/runs/:payrollRunId/execution/decisions', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const actorUserId = actorId(req);
  const key = idempotencyKey(req);
  const decision = req.body?.decision;
  if (!payrollRunId || !actorUserId || !key ||
      !Object.values(PayrollWorkflowDecisionType).includes(decision)) {
    return res.status(400).json({
      message: 'Valid payroll run, decision, and Idempotency-Key are required',
    });
  }
  try {
    return res.json({
      execution: await submitPayrollWorkflowDecision(
        actorUserId,
        payrollRunId,
        decision,
        typeof req.body?.reason === 'string' ? req.body.reason : null,
        typeof req.body?.comment === 'string' ? req.body.comment : null,
        Number(req.body?.expectedStageVersion),
        key,
      ),
    });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post('/runs/:payrollRunId/execution/corrections', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const actorUserId = actorId(req);
  const key = idempotencyKey(req);
  if (!payrollRunId || !actorUserId || !key ||
      typeof req.body?.reason !== 'string') {
    return res.status(400).json({
      message: 'Valid payroll run, correction reason, and Idempotency-Key are required',
    });
  }
  try {
    return res.json({
      execution: await submitPayrollWorkflowCorrection(
        actorUserId,
        payrollRunId,
        req.body.reason,
        key,
      ),
    });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post('/runs/:payrollRunId/execution/stages/:stageOrder/reassign', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const stageOrder = positiveId(req.params.stageOrder);
  const actorUserId = actorId(req);
  const key = idempotencyKey(req);
  if (!payrollRunId || !stageOrder || !actorUserId || !key ||
      typeof req.body?.reason !== 'string' ||
      !Number.isSafeInteger(Number(req.body?.oldAssigneeUserId)) ||
      Number(req.body?.oldAssigneeUserId) <= 0 ||
      !Number.isSafeInteger(Number(req.body?.newAssigneeUserId)) ||
      Number(req.body?.newAssigneeUserId) <= 0 ||
      !Number.isSafeInteger(Number(req.body?.expectedStageVersion)) ||
      Number(req.body?.expectedStageVersion) <= 0) {
    return res.status(400).json({
      message: 'Valid payroll run, stage, reassignment reason, and Idempotency-Key are required',
    });
  }
  try {
    return res.json({
      execution: await reassignPayrollWorkflowStage(
        actorUserId,
        payrollRunId,
        stageOrder,
        Number(req.body?.oldAssigneeUserId),
        Number(req.body?.newAssigneeUserId),
        req.body.reason,
          Number(req.body?.expectedStageVersion),
        key,
      ),
    });
  } catch (error) {
    return respondError(res, error);
  }
});

export default router;
