import { Router } from 'express';
import { getCEOOverview } from '../../../controllers/reports/ceo/ceoController';
import { authenticateJWT } from '../../../middleware/auth';


const router = Router();

router.get('/overview', authenticateJWT, getCEOOverview);

export default router;
