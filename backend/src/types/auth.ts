export type AdminRole = 'super_admin';
export type PartnerRole = 'agent' | 'sub_agent';
export interface SessionUser { id: string; role: AdminRole | PartnerRole; sessionId: string; }
