import hrRoutes from './hr';
import { Router } from 'express';

const router = Router();

router.use('/hr', hrRoutes);

export default router;
