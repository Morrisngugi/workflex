import { Router } from 'express';
import { getCEOOverview } from '../../../controllers/reports/ceo/ceoController';
import {
  getWorkforceAnalytics,
  getPayrollOverview,
  getApprovalQueue,
  getEmployeeEngagement,
  getCriticalAlerts
} from '../../../controllers/reports/ceo/ceoMetricsController';
import { authenticateJWT } from '../../../middleware/auth';
import { requireCompanyPermission, requireRole, Permission } from '../../../middleware/permissions';

const router = Router();

// Apply authentication to all routes
router.use(authenticateJWT);
router.use(requireRole('ceo', 'managing_director'));
router.use(requireCompanyPermission(Permission.VIEW_HR_REPORTS));

// Original overview endpoint
router.get('/overview', getCEOOverview);

// Comprehensive CEO metrics
router.get('/workforce-analytics', getWorkforceAnalytics);
router.get('/payroll-overview', getPayrollOverview);
router.get('/approval-queue', getApprovalQueue);
router.get('/engagement', getEmployeeEngagement);
router.get('/alerts', getCriticalAlerts);

export default router;
