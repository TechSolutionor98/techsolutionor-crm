# Tech Solutionor Partnership CRM

Standalone Partnership CRM foundation for Tech Solutionor. This application is intentionally independent from the public website and its existing website-admin authentication.

## Local setup

1. Copy `.env.example` to `.env.local`. The frontend runtime needs only `CRM_EXPRESS_URL`; database credentials stay in `backend/.env` and are never exposed to the frontend.
2. Install dependencies with `npm install`.
3. Provision the first administrator through the protected local command. This one-off CLI is the only frontend script that talks to MongoDB directly, so run it with the backend database settings (`MONGODB_URI`, `PARTNERSHIP_DB_NAME`, `PARTNERSHIP_ADMIN_SESSION_SECRET`, `PARTNERSHIP_CSRF_SECRET`) present in your shell only — do not put them in the frontend `.env.local`. Use a dedicated development database; do not point it at production for write testing:

```bash
npm run provision:admin -- --email admin@example.test --name "Local Admin"
```

The command requires `PARTNERSHIP_ADMIN_INITIAL_PASSWORD` to be set in the shell for local development. It never uses a default password.

4. Run `npm run dev` and open `http://localhost:3010/login`.

The CRM does not trust the existing website `jwt` cookie. Partnership administrator sessions use the host-only `partnership_admin_session` cookie.

## Phase 04.B development demo data

Against the isolated development database only, seed synthetic management records with `npm run demo:seed`. The command is repeatable and only replaces records tagged `demoKey: phase04b-demo-v1`. Remove only those records with `npm run demo:cleanup`. Demo invitations use a mock, non-delivery transport; no email or activation token is sent or exposed.

Local management routes are available at `http://localhost:3010/login` and, after Super Admin sign-in, `http://localhost:3010/admin`.

## Phase 04.B.1 manual application testing

For the existing isolated setup, open [CRM Applications](http://localhost:3010/admin/applications) and choose **Open local form**. This development-only link opens [the website on port 3000](http://localhost:3000/agent-partnership#partner-inquiries). The regular website command on port 3003 uses separate settings and does not feed this development outbox.

1. Choose a program and use synthetic details with an address such as `review@example.test`. The local mail catcher saves the verification code for ten minutes. In PowerShell from this CRM folder, read your own test code with `Get-Content -LiteralPath .\scratch\local-private\review@example.test.otp`.
2. Verify the email, complete the second step and submit. Return to CRM Applications and clear any active filters. The list refreshes on focus. Use **Refresh list** if delivery is still pending.
3. Review the new application. Approval, account creation and invitation initiation each require a separate action. Development invitations are recorded locally without email delivery.

To restart the existing setup, first check that the private settings and the isolated website MongoDB service on port 27141 are available. Run `node scripts/local-phase04b1.cjs check` to validate configuration. For each stopped service, run its command in a separate terminal from this directory.

| Service | Command |
| --- | --- |
| Local SMTP on port 2526 | `node scripts/local-phase04b1.cjs mail` |
| Development CRM on port 3010 | `node scripts/local-phase04b1.cjs crm-dev` |
| Isolated website on port 3000 and its outbox worker | `node scripts/local-phase04b1.cjs website-dev` |

The launcher supplies settings to these processes without editing environment files. Only new submissions from the enabled website enter its outbox.

## Scope

This foundation includes the independent shell, authentication boundary, session management, audit foundation, MongoDB access, and a real database-backed overview endpoint. Partnership management modules will be built in later phases.
