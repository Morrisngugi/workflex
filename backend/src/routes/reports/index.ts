import hrRoutes from './hr';
import ceoRoutes from './ceo';
import { Router } from 'express';

const router = Router();

router.use('/hr', hrRoutes);
router.use('/ceo', ceoRoutes);

export default router;
