# Tech Solutionor Partnership CRM — Permanent Development Standards

## 1. Development Objectives

- Deliver a complete, professional, secure, scalable, and production-ready CRM.
- Prioritize development speed without compromising functionality, security, reliability, or code quality.
- Follow the approved Master Development Roadmap and reference CRM requirements.
- Do not skip important features or silently reduce the approved scope.
- Choose the simplest reliable and efficient implementation.

## 2. Code Reusability and Clean Code

- Inspect existing implementations before creating new files, components, services, or utilities.
- Reuse and extend existing functionality wherever practical.
- Build shared reusable UI components, API clients, validators, middleware, hooks, types, and utilities.
- Follow DRY, KISS, YAGNI, separation of concerns, and practical SOLID principles.
- Avoid duplicate code, unnecessary abstractions, excessive dependencies, and overengineering.
- Keep code concise, readable, maintainable, and properly organized.
- Do not rebuild existing working functionality unnecessarily.

## 3. Architecture

- Maintain the independent Next.js TypeScript frontend and Express TypeScript backend.
- Use MongoDB with appropriate schemas, indexes, validation, and efficient queries.
- Maintain clear separation between frontend, backend, and shared contracts.
- Centralize common business logic.
- Enforce authorization and record ownership on the backend.
- Preserve existing working functionality and approved architectural decisions.

## 4. UI/UX Standards

- Maintain Tech Solutionor brand colors: #1B4E2C, #41B349, and #FFFFFF.
- Create premium, modern, professional, and responsive CRM interfaces.
- Reuse existing tables, forms, filters, pagination, modals, cards, charts, layouts, and status components.
- Maintain consistent spacing, typography, accessibility, and interaction patterns.
- Provide proper loading, empty, success, and error states.
- Avoid unnecessary animations and heavy UI implementations.

## 5. Functional Completeness

- Every feature must include the required frontend, backend, database integration, validation, permissions, and error handling.
- Do not mark placeholder interfaces or mock-data functionality as completed.
- Verify real API integration and database operations.
- Maintain secure role-based and record-level access for Super Admin, Agent, and Sub-Agent.
- Preserve approved manual account creation, invitation, and business approval workflows.
- Maintain the approved CRM hierarchy and independent website architecture.
- Include all approved business modules from the Master Development Roadmap and reference CRM requirements.

## 6. Development Speed and Efficiency

- Avoid unnecessary sub-phases and repetitive diagnostics.
- Group related tasks logically and complete modules end to end.
- Use existing working patterns instead of rebuilding the same functionality.
- Run focused tests during development and appropriate regression tests before phase completion.
- If a diagnostic attempt repeatedly fails, identify the blocker and use a practical alternative rather than repeating the same operation.
- Avoid unrelated refactoring and unnecessary changes to working modules.
- Do not repeatedly investigate already verified functionality unless new evidence indicates a regression.
- Prioritize completing working features efficiently.

## 7. Security and Reliability

- Never weaken authentication, authorization, validation, or security controls to make tests pass.
- Never expose credentials, session tokens, or sensitive information.
- Prevent unauthorized access, duplicate records, and invalid business operations.
- Handle edge cases, failures, and data consistency properly.
- Do not modify production systems, credentials, or unrelated projects without explicit approval.
- Do not change operating system permissions or security settings without explicit approval.

## 8. Definition of Done

A feature is complete only when:

- Required functionality is implemented.
- Frontend and backend are properly integrated.
- Database operations work correctly.
- Authentication and permissions are enforced.
- Relevant automated and real integration tests pass.
- UI is responsive and consistent.
- TypeScript checks and applicable builds pass.
- Existing functionality remains unaffected.
- Remaining limitations are explicitly documented.

Distinguish implemented functionality, automated testing, and actual browser/database verification.

## 9. Phase Completion Report

Provide a concise report containing:

- Completed functionality.
- Existing components and utilities reused.
- New and modified files.
- API and database changes.
- Actual testing results.
- Remaining blockers or incomplete requirements.
- Readiness for the next phase.

## 10. Permanent Restrictions

- Do not modify the original Tech Solutionor website without explicit approval.
- Do not terminate manually running frontend or backend servers without approval.
- Do not start duplicate servers on occupied ports.
- Do not commit, push, deploy, or perform production migrations without explicit approval.
- Do not start a new development phase without my instructions.
- Preserve existing database records and working functionality.

Always choose the simplest reliable, secure, maintainable, and efficient implementation that satisfies the complete approved requirements.
