import { Router } from 'express';
import { getHealth, getReady, getVersion } from '../controllers/system-controller.js';

export const systemRouter = Router();
systemRouter.get('/health', getHealth);
systemRouter.get('/ready', getReady);
systemRouter.get('/version', getVersion);
