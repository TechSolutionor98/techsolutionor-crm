# Authentication source, cutover, and rollback

## Active source during Phase 04.D.3.1

- **Super Admin login, session, and logout**: Express backend on port 5000 through
  same-origin Next.js route handlers on port 3010.
- **Partner login and activation endpoints**: Express backend, not yet used by CRM UI pages.
- **Legacy Next.js admin business APIs**: still active and unchanged. They will migrate in
  Phase 04.D.4 only after endpoint-by-endpoint verification.
- **Website CMS authentication**: untouched and never accepted by the CRM Express session
  middleware.

## Compatibility contract

The proxy preserves the existing frontend contract:

| Route | Request | Response |
| --- | --- | --- |
| `POST /api/auth/login` | `{ email, password }` | `{ ok, user }` or `{ error }` |
| `GET /api/auth/session` | session cookie | `{ authenticated, user }`, 401 when absent |
| `POST /api/auth/logout` | session cookie | `{ ok: true }` |

Express's richer `{ ok, data, requestId }` envelope remains available directly on port
5000 and through the catch-all `/api/auth/*` proxy for non-legacy paths. The three
specific compatibility routes are intentional UI adapters, not a weakened backend API.

## Session compatibility

Both implementations use:

- Cookie name `partnership_admin_session`
- SHA-256 token hashing
- `partnership_admin_sessions`
- 8-hour expiry

No session token is stored in localStorage. Cookies remain HTTP-only.

## Rollback

The previous Next.js authentication implementations remain in Git history. To roll back
the active source, restore the three route files from baseline `a5c2f2c` or the last
pre-cutover commit and restart the frontend. Do not delete the legacy APIs or database
records during migration.

## Verification boundary

Mock tests verify security logic without MongoDB. Atlas DNS connectivity remains blocked,
so live browser authentication, live session persistence, and real database writes are
not yet verified. Phase 04.D.4 must not claim live authentication until Atlas access is
restored and a real browser flow passes.