import type { NextFunction, Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import { HttpError } from '../utils/http.js';
import type { AuthUser } from './auth.js';

// Partner sessions are scoped to their own account and their Sub-Agents.
// Super Admin bypasses ownership scoping.
export async function partnerDataScope(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = req.user as AuthUser | undefined;
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Authentication required.');
    if (user.kind === 'super_admin') { next(); return; }
    const agentIds = [user.id];
    if (user.role === 'agent') {
      const db = (await import('../config/database.js')).getDb;
      const database = await db();
      const children = await database.collection('partner_accounts').find({ parentAgentId: /^[a-f\d]{24}$/i.test(user.id) ? new ObjectId(user.id) : user.id, role: 'sub_agent' } as never, { projection: { _id: 1 } } as never).toArray();
      agentIds.push(...children.map((child) => String(child._id)));
    }
    (req as Request & { dataScope?: { agentIds: string[] } }).dataScope = { agentIds };
    next();
  } catch (error) { next(error); }
}

export function readDataScope(req: Request): { agentIds: string[] } | null {
  return (req as Request & { dataScope?: { agentIds: string[] } }).dataScope ?? null;
}