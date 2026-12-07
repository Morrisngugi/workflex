import { Router } from 'express';
import { getFinanceOverview } from '../../../controllers/reports/finance/financeController';
import { authenticateJWT } from '../../../middleware/auth';
import { requireCompanyPermission, Permission } from '../../../middleware/permissions';

const router = Router();

router.use(authenticateJWT);
router.use(requireCompanyPermission(Permission.VIEW_FINANCIAL_REPORTS));

router.get('/overview', getFinanceOverview);

export default router;
