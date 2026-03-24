import { Router } from 'express';
import { getFinanceOverview } from '../../../controllers/reports/finance/financeController';

const router = Router();

// No authentication middleware for parity with CEO/HR reports
router.get('/overview', getFinanceOverview);

export default router;
