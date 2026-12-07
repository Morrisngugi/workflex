import { Router } from 'express';
import { getHeadcount, getDepartmentList, getGenderDiversity, getAttendanceSummary, getAbsenteeismTrends, getLeaveBalances, getTurnover } from '../../../controllers/reports/hr/hrController';
import { authenticateJWT } from '../../../middleware/auth';
import { requireCompanyPermission, Permission } from '../../../middleware/permissions';

const router = Router();

router.use(authenticateJWT);
router.use(requireCompanyPermission(Permission.VIEW_HR_REPORTS));

router.get('/headcount', getHeadcount);
router.get('/department-list', getDepartmentList);
router.get('/gender-diversity', getGenderDiversity);
router.get('/attendance-summary', getAttendanceSummary);
router.get('/absenteeism-trends', getAbsenteeismTrends);
router.get('/leave-balances', getLeaveBalances);
router.get('/turnover', getTurnover);

export default router;
