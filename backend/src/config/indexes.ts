import type { Db, IndexSpecification, CreateIndexesOptions } from 'mongodb';

// Index definitions mirror frontend/lib/db.ts (same names/fields/options, so
// both processes create identical indexes) and add the collections only the
// backend owns: password resets, partner session tokens, role permissions
// and the crm_* modules.
//
// Creation is per-index fault tolerant: existing duplicate data can make a
// unique index fail, and that must never crash startup or block the DB
// connection. Each failure is logged as a warning naming the collection and
// index, the remaining indexes still run, and the caller gets a summary so
// an operator can clean the duplicates and restart to pick the index up.
type IndexDef = [collection: string, keys: IndexSpecification, options: CreateIndexesOptions];

const CRM_OWNED = ['crm_leads', 'crm_clients', 'crm_projects', 'crm_proposals'] as const;

const INDEXES: IndexDef[] = [
  // Admin users / sessions (frontend/lib/db.ts)
  ['partnership_admin_users', { normalizedEmail: 1 }, { unique: true, name: 'partnership_admin_email_unique' }],
  ['partnership_admin_sessions', { tokenHash: 1 }, { unique: true, name: 'partnership_admin_session_token_unique' }],
  ['partnership_admin_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0, name: 'partnership_admin_session_ttl' }],
  ['partnership_admin_sessions', { adminUserId: 1, expiresAt: 1, revokedAt: 1 }, { name: 'partnership_admin_sessions_account' }],

  // Audit (frontend/lib/db.ts)
  ['partnership_audit_events', { createdAt: -1, action: 1 }, { name: 'partnership_audit_recent' }],
  ['partnership_audit_events', { actorId: 1, createdAt: -1 }, { name: 'partnership_audit_actor_recent' }],
  ['partnership_audit_events', { target: 1, createdAt: -1 }, { name: 'partnership_audit_target_recent' }],

  // Applications: reference + website idempotency (frontend/lib/db.ts)
  ['partner_applications', { status: 1, createdAt: -1 }, { name: 'partnership_applications_status_date' }],
  ['partner_applications', { applicantType: 1, partnershipCategory: 1, status: 1, createdAt: -1 }, { name: 'partnership_applications_filters' }],
  ['partner_applications', { applicationReference: 1 }, { unique: true, sparse: true, name: 'partnership_application_reference_unique' }],
  ['partner_applications', { sourceSystem: 1, sourceApplicationId: 1 }, { unique: true, partialFilterExpression: { sourceSystem: 'techsolutionor-website' }, name: 'website_application_idempotency' }],

  // Integration nonces expire (frontend/lib/db.ts); _id is the nonce itself.
  ['partnership_integration_nonces', { expiresAt: 1 }, { expireAfterSeconds: 0, name: 'partnership_integration_nonce_ttl' }],

  // Partner accounts (frontend/lib/db.ts)
  ['partner_accounts', { role: 1, status: 1, createdAt: -1 }, { name: 'partnership_accounts_role_status_date' }],
  ['partner_accounts', { normalizedEmail: 1 }, { unique: true, sparse: true, name: 'partnership_account_email_unique' }],
  ['partner_accounts', { accountReference: 1 }, { unique: true, sparse: true, name: 'partnership_account_reference_unique' }],
  ['partner_accounts', { applicationId: 1 }, { unique: true, sparse: true, name: 'partnership_account_application_unique' }],
  ['partner_accounts', { parentAgentId: 1, status: 1, createdAt: -1 }, { name: 'partnership_account_parent_status' }],
  // Phase 1 referral codes: unique when present; legacy accounts without a
  // code are backfilled on read (GET /api/partner/referral and /me).
  ['partner_accounts', { referralCode: 1 }, { unique: true, sparse: true, name: 'partnership_account_referral_code_unique' }],

  // Activation invitations (frontend/lib/db.ts)
  ['activation_invitations', { tokenHash: 1 }, { unique: true, name: 'partnership_invitation_token_unique' }],
  ['activation_invitations', { accountId: 1, status: 1, expiresAt: 1 }, { name: 'partnership_invitation_account_status' }],
  ['activation_invitations', { accountId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' }, name: 'partnership_invitation_one_pending' }],

  ['partner_admin_notes', { targetType: 1, targetId: 1, createdAt: -1 }, { name: 'partnership_admin_notes_target' }],

  // Partner sessions: account lookup (frontend) + token uniqueness/TTL (backend)
  ['partner_sessions', { accountId: 1, expiresAt: 1, revokedAt: 1 }, { name: 'partnership_partner_sessions_account' }],
  ['partner_sessions', { tokenHash: 1 }, { unique: true, name: 'partnership_partner_session_token_unique' }],
  ['partner_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0, name: 'partnership_partner_session_ttl' }],

  // Password resets (backend only)
  ['partnership_password_resets', { tokenHash: 1 }, { unique: true, name: 'partnership_password_reset_token_unique' }],
  ['partnership_password_resets', { subjectId: 1, status: 1, expiresAt: 1 }, { name: 'partnership_password_reset_subject_status' }],
  ['partner_password_resets', { tokenHash: 1 }, { unique: true, name: 'partner_password_reset_token_unique' }],
  ['partner_password_resets', { subjectId: 1, status: 1, expiresAt: 1 }, { name: 'partner_password_reset_subject_status' }],

  // Role permissions: one document per role (backend only)
  ['role_permissions', { role: 1 }, { unique: true, name: 'role_permissions_role_unique' }],

  // CRM modules: ownership/assignment + status list queries (backend only)
  ...CRM_OWNED.flatMap((collection): IndexDef[] => [
    [collection, { ownerId: 1, status: 1, updatedAt: -1 }, { name: `${collection}_owner_status` }],
    [collection, { assignedAgentId: 1, status: 1, updatedAt: -1 }, { name: `${collection}_assigned_agent_status` }],
    [collection, { assignedSubAgentId: 1, status: 1, updatedAt: -1 }, { name: `${collection}_assigned_sub_agent_status` }],
    [collection, { status: 1, updatedAt: -1 }, { name: `${collection}_status_updated` }],
    [collection, { reference: 1 }, { unique: true, sparse: true, name: `${collection}_reference_unique` }],
  ]),
  // One client per converted lead, even under concurrent convert requests.
  ['crm_clients', { convertedFromLeadId: 1 }, { unique: true, sparse: true, name: 'crm_clients_converted_from_lead_unique' }],
  ['crm_projects', { clientId: 1, status: 1 }, { name: 'crm_projects_client_status' }],
  ['crm_proposals', { clientId: 1, status: 1 }, { name: 'crm_proposals_client_status' }],
  ['crm_services', { status: 1, name: 1 }, { name: 'crm_services_status_name' }],
  ['crm_tasks', { projectId: 1, status: 1, createdAt: 1 }, { name: 'crm_tasks_project_status' }],
  ['crm_tasks', { assigneeId: 1, status: 1 }, { name: 'crm_tasks_assignee_status' }],
  ['crm_lead_activity', { leadId: 1, createdAt: -1 }, { name: 'crm_lead_activity_lead_date' }],
  // Phase 1: Today (follow-ups due / stale leads), referral attribution and
  // soft leads. Backend-only collections/fields; not mirrored in the
  // frontend index list.
  ['crm_leads', { nextFollowUpAt: 1, status: 1 }, { name: 'crm_leads_follow_up_due' }],
  ['crm_leads', { lastActivityAt: 1, status: 1 }, { name: 'crm_leads_last_activity' }],
  ['crm_leads', { referralCode: 1, createdAt: -1 }, { name: 'crm_leads_referral_code' }],
  ['crm_soft_leads', { ownerId: 1, status: 1, createdAt: -1 }, { name: 'crm_soft_leads_owner_status' }],
  ['crm_soft_leads', { assignedAgentId: 1, status: 1, createdAt: -1 }, { name: 'crm_soft_leads_assigned_agent_status' }],
  ['crm_soft_leads', { assignedSubAgentId: 1, status: 1, createdAt: -1 }, { name: 'crm_soft_leads_assigned_sub_agent_status' }],
  ['crm_soft_leads', { status: 1, createdAt: -1 }, { name: 'crm_soft_leads_status_created' }],
  ['crm_project_activity', { projectId: 1, createdAt: -1 }, { name: 'crm_project_activity_project_date' }],
  // Phase 2: invoices, affiliates, team members, salespeople + lead links.
  ['crm_invoices', { ownerId: 1, status: 1, paidAt: -1 }, { name: 'crm_invoices_owner_status_paid' }],
  ['crm_invoices', { assignedAgentId: 1, status: 1, paidAt: -1 }, { name: 'crm_invoices_assigned_agent_status' }],
  ['crm_invoices', { assignedSubAgentId: 1, status: 1, paidAt: -1 }, { name: 'crm_invoices_assigned_sub_agent_status' }],
  ['crm_invoices', { clientId: 1, status: 1 }, { name: 'crm_invoices_client_status' }],
  ['crm_invoices', { projectId: 1, status: 1 }, { name: 'crm_invoices_project_status' }],
  ['crm_invoices', { reference: 1 }, { unique: true, sparse: true, name: 'crm_invoices_reference_unique' }],
  ['crm_affiliates', { code: 1 }, { unique: true, name: 'crm_affiliates_code_unique' }],
  ['crm_affiliates', { ownerId: 1, status: 1, createdAt: -1 }, { name: 'crm_affiliates_owner_status' }],
  ['crm_team_members', { tokenHash: 1 }, { unique: true, sparse: true, name: 'crm_team_members_token_unique' }],
  ['crm_team_members', { ownerId: 1, status: 1, createdAt: -1 }, { name: 'crm_team_members_owner_status' }],
  ['crm_team_members', { email: 1, status: 1 }, { name: 'crm_team_members_email_status' }],
  ['crm_salespeople', { ownerId: 1, status: 1, createdAt: -1 }, { name: 'crm_salespeople_owner_status' }],
  ['crm_leads', { salespersonId: 1, status: 1 }, { name: 'crm_leads_salesperson_status' }],
  ['crm_leads', { affiliateId: 1, createdAt: -1 }, { name: 'crm_leads_affiliate_created' }],
  ['crm_clients', { affiliateId: 1, createdAt: -1 }, { name: 'crm_clients_affiliate_created' }],
  ['crm_tasks', { ownerId: 1, status: 1, dueDate: 1 }, { name: 'crm_tasks_owner_status_due' }],
  ['crm_tasks', { leadId: 1, status: 1, dueDate: 1 }, { name: 'crm_tasks_lead_status_due' }],
];

export type IndexSummary = { created: string[]; failed: string[] };

export async function ensureIndexes(
  db: Db,
  warn: (message: string) => void = (message) => console.warn(message),
): Promise<IndexSummary> {
  const summary: IndexSummary = { created: [], failed: [] };
  await Promise.all(INDEXES.map(async ([collection, keys, options]) => {
    const label = `${collection}.${String(options.name)}`;
    try {
      await db.collection(collection).createIndex(keys, options);
      summary.created.push(label);
    } catch (error) {
      summary.failed.push(label);
      const reason = error instanceof Error ? error.message : 'unknown error';
      warn(`[indexes] WARNING: could not create index ${label}: ${reason}. Startup continues; clean up duplicate/conflicting data and restart to retry.`);
    }
  }));
  return summary;
}
