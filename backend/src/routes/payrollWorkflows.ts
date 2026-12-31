import { Router, Request, Response } from 'express';
import { authenticateJWT } from '../middleware/auth';
import { PayrollAuthorizationError } from '../services/payrollAuthorization';
import {
  activatePayrollWorkflowDefinition,
  archivePayrollWorkflowDefinition,
  createPayrollWorkflowDefinition,
  createPayrollWorkflowVersion,
  getPayrollRunWorkflowSnapshot,
  listPayrollWorkflowAssigneeOptions,
  listPayrollWorkflowDefinitions,
  PayrollWorkflowDefinitionInput,
  PayrollWorkflowError,
  updatePayrollWorkflowDraft,
} from '../services/PayrollWorkflowService';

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
  if (error instanceof PayrollWorkflowError || error instanceof PayrollAuthorizationError) {
    res.status(error.statusCode).json({
      message: error.message,
      code: error.code,
      ...(error instanceof PayrollWorkflowError && error.details
        ? { details: error.details }
        : {}),
    });
    return;
  }
  if (typeof error === 'object' && error !== null && 'code' in error &&
      (error.code === '23505' || error.code === '23514')) {
    res.status(409).json({ message: 'Workflow configuration conflicts with a database constraint' });
    return;
  }
  console.error('[PAYROLL_WORKFLOW] Request failed', error);
  res.status(500).json({ message: 'Payroll workflow request failed' });
}

function validDefinitionInput(value: unknown): value is PayrollWorkflowDefinitionInput {
  return typeof value === 'object' && value !== null &&
    'name' in value && 'stages' in value;
}

router.get('/companies/:companyId/workflows', authenticateJWT, async (req, res) => {
  const companyId = positiveId(req.params.companyId);
  const actorId = actorIdFromRequest(req);
  if (!companyId || !actorId) {
    return res.status(400).json({ message: 'Valid company ID is required' });
  }
  try {
    const definitions = await listPayrollWorkflowDefinitions(actorId, companyId);
    return res.json({ definitions, count: definitions.length });
  } catch (error) {
    return respondError(res, error);
  }
});

router.get('/companies/:companyId/workflow-assignees', authenticateJWT, async (req, res) => {
  const companyId = positiveId(req.params.companyId);
  const actorId = actorIdFromRequest(req);
  if (!companyId || !actorId) {
    return res.status(400).json({ message: 'Valid company ID is required' });
  }
  try {
    const assignees = await listPayrollWorkflowAssigneeOptions(actorId, companyId);
    return res.json({ assignees, count: assignees.length });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post('/companies/:companyId/workflows', authenticateJWT, async (req, res) => {
  const companyId = positiveId(req.params.companyId);
  const actorId = actorIdFromRequest(req);
  if (!companyId || !actorId || !validDefinitionInput(req.body)) {
    return res.status(400).json({ message: 'Valid company ID and workflow definition are required' });
  }
  try {
    const definition = await createPayrollWorkflowDefinition(actorId, companyId, req.body);
    return res.status(201).json({ definition });
  } catch (error) {
    return respondError(res, error);
  }
});

router.post(
  '/companies/:companyId/workflows/:workflowId/versions',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const workflowId = positiveId(req.params.workflowId);
    const actorId = actorIdFromRequest(req);
    if (!companyId || !workflowId || !actorId) {
      return res.status(400).json({ message: 'Valid company and workflow IDs are required' });
    }
    try {
      const definition = await createPayrollWorkflowVersion(actorId, companyId, workflowId);
      return res.status(201).json({ definition });
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.put(
  '/companies/:companyId/workflow-definitions/:definitionId',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const definitionId = positiveId(req.params.definitionId);
    const actorId = actorIdFromRequest(req);
    const expectedRevision = Number(req.body?.expectedRevision);
    const { expectedRevision: _expectedRevision, ...input } = req.body ?? {};
    if (!companyId || !definitionId || !actorId ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision <= 0 ||
        !validDefinitionInput(input)) {
      return res.status(400).json({
        message: 'Valid company, definition, expectedRevision, and workflow definition are required',
      });
    }
    try {
      const definition = await updatePayrollWorkflowDraft(
        actorId,
        companyId,
        definitionId,
        expectedRevision,
        input,
      );
      return res.json({ definition });
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.post(
  '/companies/:companyId/workflow-definitions/:definitionId/activate',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const definitionId = positiveId(req.params.definitionId);
    const actorId = actorIdFromRequest(req);
    const expectedRevision = Number(req.body?.expectedRevision);
    if (!companyId || !definitionId || !actorId ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision <= 0) {
      return res.status(400).json({ message: 'Valid company, definition, and expectedRevision are required' });
    }
    try {
      const definition = await activatePayrollWorkflowDefinition(
        actorId,
        companyId,
        definitionId,
        expectedRevision,
      );
      return res.json({ definition });
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.post(
  '/companies/:companyId/workflow-definitions/:definitionId/archive',
  authenticateJWT,
  async (req, res) => {
    const companyId = positiveId(req.params.companyId);
    const definitionId = positiveId(req.params.definitionId);
    const actorId = actorIdFromRequest(req);
    const expectedRevision = Number(req.body?.expectedRevision);
    if (!companyId || !definitionId || !actorId ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision <= 0) {
      return res.status(400).json({ message: 'Valid company, definition, and expectedRevision are required' });
    }
    try {
      const definition = await archivePayrollWorkflowDefinition(
        actorId,
        companyId,
        definitionId,
        expectedRevision,
      );
      return res.json({ definition });
    } catch (error) {
      return respondError(res, error);
    }
  },
);

router.get('/runs/:payrollRunId/workflow-snapshot', authenticateJWT, async (req, res) => {
  const payrollRunId = positiveId(req.params.payrollRunId);
  const actorId = actorIdFromRequest(req);
  if (!payrollRunId || !actorId) {
    return res.status(400).json({ message: 'Valid payroll run ID is required' });
  }
  try {
    const snapshot = await getPayrollRunWorkflowSnapshot(actorId, payrollRunId);
    return res.json({ snapshot });
  } catch (error) {
    return respondError(res, error);
  }
});

export default router;
