# Phase 04.B.1 integration verification

December 21–22, 2026 · Local development · Chromium via Playwright

Both projects were started through `scripts/local-phase04b1.cjs`. The website used loopback MongoDB on port 27141 with a single readWrite grant on `techsolutionor_website_dev`. The CRM URI path and selected database both matched `techsolutionor_partnership_dev`. The local SMTP catcher on 127.0.0.1 port 2526 captured four verification messages. All four codes were entered in the real form. No application was inserted manually.

## Results

| Test | Observed result | Evidence |
| --- | --- | --- |
| Disabled integration | White-Label Co-Engineering submission returned 201. Website stored the existing application shape without outbox fields. No CRM copy appeared after re-enabling. | [Confirmation](disabled-confirmation.png) |
| Individual | Morgan Reed, Agency & Referral Partner. OTP, drawn signature, submission 201, delivered on attempt 1. | [Form](individual-profile.png) · [CRM](individual-crm-pending_review.png) |
| Company | Rowan Vale, Vale Systems Test, Technology & Cloud Integration. OTP, drawn signature, submission 201, delivered on attempt 1. | [Form](company-profile.png) · [CRM](company-crm-pending_review.png) |
| Details | Checked applicant name, email, type, category, country and masked account in the CRM dialog. Compared profile and category fields with the source through the authenticated detail API. Verified phone, email verification, agreement, currency and signature method. | [Dashboard](dashboard-2.png) |
| Duplicate prevention | A repeat form POST returned 409. Two separately signed duplicate deliveries returned 200 with the same CRM ID. A second linked account request returned 409. | [Individual confirmation](individual-confirmation.png) |
| Manual approval | Approve only returned 200. Counts stayed at 4 accounts and 2 invitations. | [Approved](approval-only.png) |
| Account creation | Opened Create CRM account and manually entered the approved application ID from the navigation URL and the applicant details. Creation returned 201 and produced one pending activation account. Invitations stayed at 2. | [Pending account](account-pending.png) |
| Invitation | Separate initiation returned 201. One pending invitation was recorded using the development transport. No activation email was sent. | [Confirmation](invitation-confirmed.png) · [After restart](invitations-after-restart.png) |
| Downtime and restart | Confirmed CRM offline. A signed browser application returned 201 and was pending with zero CRM copies. Restarted website and worker, then CRM. Automatic delivery completed on attempt 4 with one CRM record and one receipt audit event. | [Confirmation](restart-confirmation.png) · [Recovered record](restart-crm-pending_review.png) · [Dashboard](dashboard-3.png) |

## Counts during verification

| Stage | CRM applications | Pending review | Approved | Accounts | Invitations |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before submissions | 4 | — | — | 4 | 2 |
| Individual and Company received | 6 | 3 | 1 | 4 | 2 |
| Approval only | 6 | 2 | 2 | 4 | 2 |
| Account created | 6 | 2 | 2 | 5 | 2 |
| Invitation initiated | 6 | 2 | 2 | 5 | 3 |
| Recovery complete | 7 | 3 | 2 | 5 | 3 |
| After cleanup | 4 | — | — | 4 | 2 |

The recovered dashboard showed 3 Agency & Referral, 2 Technology & Cloud, 1 White-Label and 1 Regional Reseller application. Dashboard totals and categories matched development database counts.

## Regression scope and limits

The homepage, About and Contact redirects, program listing, application form and partner login all reached HTTP 200 and rendered headings with integration off and on. The [mobile form](mobile-form.png) fit a 390 px viewport. The browser blocked third-party requests, including Google Fonts. The first CRM run logged stylesheet load events. Local pages rendered with fallback fonts. The comparison excluded the remote stylesheet. This was a targeted browser regression check. External services and unrelated website workflows were outside the run.

Website production build passed with 84 static pages. Website build settings skip lint and type checks. CRM type check and production build passed after the intake fix, with 19 static pages. The CRM now verifies and decodes the website's encrypted requests, checks category fields locally and signs both new and duplicate receipts. Its rate limit window resets after expiration. Integration remains limited to development.

## Cleanup and local review

Removed the four synthetic website submissions, three CRM copies, their temporary account and invitation, the test administrator, its two sessions and related test records. The website returned to zero applications and accounts. CRM counts returned to baseline, including the two existing administrators. The original administrator credentials and environment files were untouched. No production database access, commit, push, deployment or Phase 05 work occurred.

- [Website](http://localhost:3000/)
- [Application form](http://localhost:3000/agent-partnership?category=agency-referral#partner-inquiries)
- [CRM login](http://localhost:3010/login)
- [CRM dashboard](http://localhost:3010/admin)

The local OTP catcher saves codes for synthetic .test addresses for up to ten minutes in the private launcher directory. Both projects and the worker remain running with integration enabled.
