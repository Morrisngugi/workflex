import hrRoutes from './hr';
import ceoRoutes from './ceo';
import financeRoutes from './finance';
import { Router } from 'express';

const router = Router();

router.use('/hr', hrRoutes);
router.use('/ceo', ceoRoutes);
router.use('/finance', financeRoutes);

export default router;
