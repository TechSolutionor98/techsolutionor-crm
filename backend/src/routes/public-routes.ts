import { Router } from 'express';
import { publicRateLimit } from '../middlewares/rate-limit.js';
import * as publicController from '../controllers/public-controller.js';

// Unauthenticated referral intake. No session, no CSRF origin check (public
// forms are cross-origin by design); protection is the strict schemas plus
// the tight per-IP rate limit.
export const publicRouter = Router();

publicRouter.use(publicRateLimit);
publicRouter.post('/referral/:code/lead', publicController.postPublicReferralLead);
publicRouter.post('/referral/:code/sub-agent', publicController.postPublicReferralSubAgent);
publicRouter.post('/team/activate', publicController.postPublicTeamActivate);
