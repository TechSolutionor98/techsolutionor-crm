import { Router } from 'express';
import { authRateLimit } from '../middlewares/rate-limit.js';
import { csrfProtection } from '../middlewares/csrf.js';
import { requireAuthenticated, requireSuperAdmin, requirePartnerRole } from '../middlewares/auth.js';
import { postLogin, postLogout, getSession, postChangePassword, postActivate, postForgotPassword, postResetPassword } from '../controllers/auth-controller.js';

export const authRouter = Router();

authRouter.post('/login', authRateLimit, csrfProtection, postLogin);
authRouter.post('/logout', csrfProtection, requireAuthenticated, postLogout);
authRouter.get('/session', getSession);
authRouter.post('/change-password', csrfProtection, requireAuthenticated, postChangePassword);
authRouter.post('/activate', authRateLimit, csrfProtection, postActivate);
authRouter.post('/forgot-password', authRateLimit, csrfProtection, postForgotPassword);
authRouter.post('/reset-password', authRateLimit, csrfProtection, postResetPassword);

// Role-isolated demo route: only partners (agents/sub-agents) pass; Super Admin tokens must not authorize.
authRouter.get('/partner-only', requirePartnerRole('agent', 'sub_agent'), (req, res) => {
  res.status(200).json({ ok: true, data: { partnerId: req.user?.id, role: req.user?.role }, requestId: req.requestId });
});

// Role-isolated demo route: only Super Admin passes; partner tokens must not authorize.
authRouter.get('/admin-only', requireSuperAdmin, (req, res) => {
  res.status(200).json({ ok: true, data: { adminId: req.user?.id, role: req.user?.role }, requestId: req.requestId });
});
