import { Router } from 'express';
import { getCEOOverview } from '../../../controllers/reports/ceo/ceoController';

const router = Router();

router.get('/overview', getCEOOverview);

export default router;
