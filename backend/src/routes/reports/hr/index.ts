import { Router } from 'express';
import { getHeadcount, getDepartmentList, getGenderDiversity, getAttendanceSummary, getAbsenteeismTrends, getLeaveBalances, getTurnover } from '../../../controllers/reports/hr/hrController';

const router = Router();

// HR Reports Endpoints
router.get('/headcount', getHeadcount);
router.get('/department-list', getDepartmentList);
router.get('/gender-diversity', getGenderDiversity);
router.get('/attendance-summary', getAttendanceSummary);
router.get('/absenteeism-trends', getAbsenteeismTrends);
router.get('/leave-balances', getLeaveBalances);
router.get('/turnover', getTurnover);

export default router;
