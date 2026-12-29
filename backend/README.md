# Partnership CRM Backend

Independent Node.js + Express + TypeScript API for the Tech Solutionor Partnership CRM.
It preserves the existing MongoDB records and collections and runs on port 5000.

## Start the existing CRM (two VS Code terminals)

**Terminal 1 - Express backend (port 5000)**

```powershell
cd D:\Latesttech\latesttechsolutionor\techsolutionor-partnership-crm\backend
npm install
npm run build
npm start
```

Use `npm run dev` only when the local tsx runtime is healthy. The verified workflow is
`npm run build && npm start`. Backend configuration lives in `backend/.env`; never commit it.

**Terminal 2 - existing Next.js CRM frontend (port 3010)**

```powershell
cd D:\Latesttech\latesttechsolutionor\techsolutionor-partnership-crm
npm run dev
```

The frontend proxies `/api/auth/login`, `/api/auth/session`, `/api/auth/logout`, and
`/api/auth/*` to Express. Set `CRM_EXPRESS_URL` in the root `.env.local` only if the
backend is not on `http://127.0.0.1:5000`.

Open `http://localhost:3010/login`. Sign-in creates an HTTP-only
`partnership_admin_session` cookie compatible with the existing protected pages.

## Verification

```powershell
# Backend
cd backend
npm run typecheck
npm test

# Frontend
cd ..
npm run typecheck
```

## Express endpoints

### System

- `GET /api/health` - liveness, database-independent
- `GET /api/ready` - safe database readiness; 503 when degraded
- `GET /api/version`
- `GET /api/docs` - Swagger UI, development only by default
- `GET /api/openapi.json` - OpenAPI document, development only by default

### Authentication

- `POST /api/auth/login` - Super Admin or active partner login
- `POST /api/auth/logout` - authenticated logout and session revocation
- `GET /api/auth/session` - current authenticated session
- `POST /api/auth/change-password` - authenticated password change
- `POST /api/auth/activate` - single-use partner activation
- `POST /api/auth/forgot-password` - mock email transport only
- `POST /api/auth/reset-password` - single-use password reset
- `GET /api/auth/partner-only` - Agent/Sub-Agent role isolation check
- `GET /api/auth/admin-only` - Super Admin role isolation check

## Security

- HTTP-only session cookies; no tokens in localStorage or frontend JavaScript.
- Super Admin and partner sessions use separate collections and cookies.
- Role middleware is deny-by-default; partner sessions cannot authorize admin routes.
- Same-origin frontend requests pass CSRF; genuine cross-site requests require a valid
  signed CSRF cookie/header pair.
- Zod request validation, Helmet, restricted CORS, request body limits, request IDs,
  rate limits, structured redacted logging, and audit logging.
- Activation and reset tokens are hashed, expire, and are atomically claimed once.
- Signed website integration keeps the raw request body available for signature checks.

## Manual onboarding workflow

Application submission remains followed by Super Admin review, manual approval,
manual CRM account creation, and separate manual invitation initiation. Express never
auto-approves applications, creates accounts, or sends real invitation emails.

## Database

Backend configuration uses the existing CRM development MongoDB database. The frontend
never receives database credentials. Tests use an isolated in-memory stand-in and do not
access the CRM database. No production data is accessed.