import { Router } from 'express';
import { postIntegrationApplication } from '../controllers/integration-controller.js';

export const integrationRouter = Router();
integrationRouter.post('/partnership/applications', postIntegrationApplication);
