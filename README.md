# DevTrack Pro — Engineering Operations Platform

[![CI](https://github.com/vyshnavichaganti/devtrack/actions/workflows/ci.yml/badge.svg)](https://github.com/vyshnavichaganti/devtrack/actions/workflows/ci.yml)

DevTrack Pro is a full-stack MERN engineering issue tracker and operations workspace designed to manage projects, sprints, issues, structured bug reports, SLA deadlines, activity timelines, deterministic issue triage, duplicate detection, engineering analytics, and manual GitHub link references.

- **Live Frontend Demo (Vercel):** [https://client-pi-three-75.vercel.app/](https://client-pi-three-75.vercel.app/)
- **Production Backend API (Render):** [https://devtrack-api-625p.onrender.com](https://devtrack-api-625p.onrender.com) (`GET /api/health/ready`)
- **Database:** MongoDB Atlas

---

## Features

1. **Projects & Issue Management**: Full CRUD for repositories/projects (`409 Conflict` deletion guard while issues or sprints remain) and issues (`todo`, `in-progress`, `done`; `low`, `medium`, `high`, `critical`; assignees; story points `1–21`; custom due dates; Kanban board and paginated list views).
2. **Unique Issue Identifiers (`DEV-101`, `DEV-102`, ...)**: Atomic workspace-wide counter allocation in MongoDB paired with a sparse unique index and non-destructive backfill script (`scripts/migrateIssueKeys.js`), keeping MongoDB `_id` routes compatible and preventing client-side spoofing.
3. **Structured Bug Reports**: Optional fields (`stepsToReproduce`, `expectedBehavior`, `actualBehavior`, and nested `environment: { browser, operatingSystem, device, appVersion }`) with strict validation, partial-update merging, and responsive create/edit/detail UIs.
4. **Duplicate Issue Detection**: Debounced check (`POST /api/issues/duplicates`) reusing rule-based Jaccard token similarity across up to the latest 200 issues. Displays matching `DEV-###` keys, previews, and similarity scores, lets users inspect matches without losing form drafts, and never auto-blocks creation.
5. **Activity Timeline & Comments**: Automatic server-generated audit history (`created`, `status_change`, `priority_change`, `assignee_change`, `sprint_change`, `field_update`), `resolvedAt` lifecycle timestamps, and validated comments (`1–2000` chars).
6. **SLA Monitoring**: Server-computed UTC deadlines (`critical: 24h`, `high: 48h`, `medium: 120h`, `low: 240h`, or custom `dueDate`), `on-track / at-risk / breached / met` evaluation, and native MongoDB `$expr` SLA filtering before pagination.
7. **Sprint Management**: `planned / active / completed` lifecycle, single active sprint per project guard, `409` completion block when unfinished issues remain, story-point progress bars, and `409` deletion protection.
8. **Smart Issue Triage (Deterministic & Rule-Based)**: Multi-signal weighted priority recommendation (`priority`, `confidence`, `score`, supporting `reasons`, and `missingFactors`) plus Jaccard similar-issue matching. **No external AI APIs, LLMs, or ML models are used.**
9. **Engineering Analytics**: MongoDB aggregation pipelines (`$facet`, `$lookup`) for issue distributions, average resolution time by priority, daily creation vs. completion trends, assignee workload, sprint delivery, and SLA compliance.
10. **GitHub Pull Request & Commit Linking**: Manually attach, edit, and remove up to `20` validated `https://github.com/.../pull/<n>` or `/commit/<sha>` references per issue inside `IssueDetailDrawer`. **Links and PR statuses (`open`, `merged`, `closed`, `unknown`) are stored manually—there is no OAuth, webhook, or live GitHub API sync.**

---

## Application Screenshots

Manual desktop UI screenshots captured manually in a local browser from the running local workspace (`DevTrack Platform`, `DEV-213`–`DEV-217`). These show desktop visual state and are **not** automated E2E browser test evidence:

### 1. Engineering Dashboard
![DevTrack Pro Engineering Dashboard](docs/screenshots/01-dashboard.png)

Real-time operational overview displaying KPI cards (`Total Projects`, `Open Issues`, `Avg Resolution Time`, `SLA At Risk`, `SLA Breached`, `SLA Compliance`), `SLA & Critical Risk Watch` highlighting `DEV-215`, `Priority Overview`, `Projects Overview`, and `Recent Issues`.

### 2. Projects
![DevTrack Pro Projects View](docs/screenshots/02-projects.png)

Repository/project card view showing `DevTrack Platform` (`5 issues`, `4 active`, `1 completed`) with `View`, `Edit`, and `Delete` controls alongside the sidebar `System Health` indicator (`API Online · DB connected`).

### 3. Sprints
![DevTrack Pro Sprints View](docs/screenshots/03-sprints.png)

Sprint management view with project and status filters, `+ New Sprint` action, and the clean empty state (`No sprints found` / `+ Create Sprint`) prior to sprint creation.

### 4. Issues
![DevTrack Pro Issues Table](docs/screenshots/04-issues.png)

Paginated issue workspace (`Showing 5 of 5 issues`) supporting search by `DEV-###` key or title, project/sprint/status/priority/SLA filters, inline status updates, SLA countdown badges, and row actions.

### 5. Issue Details Drawer
![DevTrack Pro Issue Details Drawer](docs/screenshots/05-issue-details.png)

Slide-over detail drawer for `DEV-217` (*Duplicate notifications received*) showing status/priority controls, `Policy SLA (48h)` metadata, `Bug Report Details`, `Development Links (0)` (`+ Add Link`), chronological `Activity Timeline & Comments (1)`, and the comment composer.

### 6. Kanban Board
![DevTrack Pro Kanban Board](docs/screenshots/06-kanban-board.png)

Three-column stage board (`Todo: 2`, `In Progress: 2`, `Done: 1`) with `DEV-###` chips, priority and SLA badges (`On Track` countdowns and `Met`), and per-card status selectors.

### 7. Engineering Analytics
![DevTrack Pro Engineering Analytics](docs/screenshots/07-analytics.png)

MongoDB aggregation analytics view with Project/Sprint/Date filters, 5 KPI summary cards, `Priority Distribution`, `Status & SLA Health`, `Resolution Time by Priority`, `Assignee Workload`, daily SVG `Creation vs Completion Trend`, and `Sprint Progress`.

---

## Technology Stack

- **Frontend**: React `^19.3.1`, Vite `^8.4.3`, Native `fetch`, Modular CSS, Oxlint `^1.97.0`
- **Backend**: Node.js (CommonJS), Express `^5.3.0`, Mongoose `^9.13.6`, CORS `^2.8.6`, Dotenv `^18.0.10`
- **Database**: MongoDB (`MongoDB Atlas` or local MongoDB `8.x` via Mongoose ODM)
- **Testing & CI**: Node.js Test Runner (`node:test`), Supertest `^7.3.2`, `mongodb-memory-server` `^12.0.0`, GitHub Actions

---

## Project Structure

```text
devtrack/
├── .github/
│   └── workflows/
│       └── ci.yml                    # GitHub Actions CI (backend unit/integration + frontend lint/build)
├── .gitignore                        # Excludes .env*, node_modules, dist, logs, .sf/
├── README.md
├── docs/
│   └── screenshots/                  # 7 manual desktop UI screenshots (01-dashboard.png .. 07-analytics.png)
├── client/                           # React + Vite SPA
│   ├── .env.example                  # Optional VITE_API_BASE_URL example
│   ├── .oxlintrc.json                # Oxlint configuration
│   ├── index.html
│   ├── package.json
│   ├── README.md
│   ├── vite.config.js                # Dev proxy: /api -> http://localhost:5000
│   ├── public/                       # Static favicon and icon assets
│   └── src/
│       ├── api/                      # apiClient, healthApi, projectApi, issueApi, activityApi, sprintApi, triageApi, analyticsApi
│       ├── assets/                   # Static SVG/PNG starter assets
│       ├── components/               # Sidebar, TopBar, FilterBar, Modal, ConfirmDialog, IssueFormModal, IssueDetailDrawer, TriagePanel, SlaBadge, StatusBadge, ProjectFormModal, ProjectDetailModal, SprintFormModal, Toast
│       ├── constants/                # Shared issue/sprint/SLA option constants
│       ├── pages/                    # DashboardPage, ProjectsPage, SprintsPage, IssuesPage, KanbanPage, AnalyticsPage
│       └── utils/                    # Date & SLA countdown formatters
└── server/                           # Express + Mongoose REST API
    ├── .env.example                  # Backend env template (no real credentials)
    ├── package.json                  # Node >=20.0.0 engine, start / dev / test / test:unit / test:integration
    ├── server.js                     # Express app, CORS allowlist, security headers, rate limiters, route mounts
    ├── config/
    │   ├── db.js                     # Mongoose connection, test-mode loopback guard, IPv4 socket preference
    │   └── dns.js                    # Dynamic DNS lookup workaround when Node defaults to 127.0.0.1
    ├── controllers/                  # health, project, issue, activity, sprint, triage, analytics
    ├── middleware/                   # securityMiddleware, validationMiddleware, errorMiddleware
    ├── models/                       # Project, Issue, IssueActivity, Sprint, Counter
    ├── routes/                       # Express routers under /api/*
    ├── scripts/
    │   └── migrateIssueKeys.js       # Non-destructive, idempotent DEV-1xx backfill script
    ├── services/                     # issueKeyService, githubLinkService, slaService, triageService
    └── test/
        ├── helpers/
        │   └── testDb.js             # Isolated 127.0.0.1 MongoMemoryServer lifecycle & cleanup helper
        ├── integration/
        │   └── api.integration.test.js # Supertest HTTP integration tests against real MongoDB persistence
        ├── issueController.test.js   # Node built-in unit tests (cross-project sprint checks & search validation)
        ├── testIsolation.test.js     # Node built-in unit tests (dotenv guard, loopback URI guard, test error handling)
        └── triage.test.js            # Node built-in unit tests (DUPLICATE_SIMILARITY_THRESHOLD & matching consistency)
```

---

## Database Models

- **Project** (`server/models/Project.js`): `name` (2–100 chars), `description` (0–1000 chars), `timestamps`.
- **Issue** (`server/models/Issue.js`):
  - Core: `issueKey` (`DEV-###`, sparse unique), `title`, `description`, `status` (`todo | in-progress | done`), `priority` (`low | medium | high | critical`), `assignee`, `project` (ref `Project`), `sprint` (ref `Sprint`), `storyPoints` (`1–21`), `resolvedAt`, `dueDate`, `slaTargetHours`, `slaDueAt`, `timestamps`.
  - Structured Bug Report: `stepsToReproduce`, `expectedBehavior`, `actualBehavior`, `environment` (`browser`, `operatingSystem`, `device`, `appVersion`).
  - GitHub Links: `developmentLinks[]` (max `20`; `type: pull_request | commit`, `url`, `title`, `reference`, `status: open | merged | closed | unknown`, `timestamps`).
- **IssueActivity** (`server/models/IssueActivity.js`): `issue` (ref `Issue`), `type` (`created | comment | status_change | priority_change | assignee_change | sprint_change | field_update`), `author`, `message`, `changes[]`, `timestamps`.
- **Sprint** (`server/models/Sprint.js`): `name`, `goal`, `project` (ref `Project`), `status` (`planned | active | completed`), `startDate`, `endDate`, `timestamps`.
- **Counter** (`server/models/Counter.js`): `_id` (`'issue'`), `seq` (atomic monotonic sequence starting above `100`).

---

## API Routes Overview

| Group | Endpoints |
|---|---|
| **Health & Readiness** | `GET /api/health`, `GET /api/health/ready` (`200` when connected, `503` otherwise) |
| **Projects** | `GET /api/projects`, `GET /api/projects/:id`, `POST /api/projects`, `PUT /api/projects/:id`, `DELETE /api/projects/:id` (`409` if issues/sprints exist) |
| **Issues** | `GET /api/issues` (`?status=&priority=&project=&sprint=&slaStatus=&search=&page=&limit=`), `GET /api/issues/key/:issueKey`, `GET /api/issues/:id`, `POST /api/issues`, `PUT /api/issues/:id`, `DELETE /api/issues/:id` |
| **Duplicate Detection** | `POST /api/issues/duplicates` (`{ title?, description?, project?, excludeIssueId?, limit? }`) |
| **Development Links** | `POST /api/issues/:id/links`, `PUT /api/issues/:id/links/:linkId`, `DELETE /api/issues/:id/links/:linkId` |
| **Activity & Comments** | `GET /api/issues/:id/activity`, `POST /api/issues/:id/comments`, `DELETE /api/issues/:id/comments/:commentId` |
| **Sprints** | `GET /api/sprints` (`?project=&status=`), `GET /api/sprints/:id`, `POST /api/sprints`, `PUT /api/sprints/:id`, `DELETE /api/sprints/:id` |
| **Smart Triage** | `POST /api/triage/analyze` |
| **Analytics** | `GET /api/analytics` (`?project=&sprint=&startDate=&endDate=`) |

All error responses return `{ success: false, message, errors? }` and omit stack traces when `NODE_ENV !== 'development'`.

---

## Installation & Setup

### Prerequisites
- Node.js `v20+` (verified on `v24.15.0`) and `npm`
- **Either** a MongoDB Atlas cluster **or** local MongoDB (e.g., Docker Desktop `mongo:8`)

### 1. Install Dependencies
```powershell
cd D:\devtrack\server
npm install

cd D:\devtrack\client
npm install
```

### 2. Configure Environment Variables

Copy `server/.env.example` to `server/.env`:
```powershell
cd D:\devtrack\server
Copy-Item .env.example .env
```

Example `server/.env` (never commit real secrets):
```env
NODE_ENV=development
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@<cluster-url>/devtrack?retryWrites=true&w=majority
CLIENT_URL=http://localhost:5173
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=300
TRIAGE_RATE_LIMIT_MAX=60
# DNS_SERVERS=8.8.8.8,1.1.1.1
# MONGO_IP_FAMILY=4
# DUPLICATE_SIMILARITY_THRESHOLD=0.2
```

For cross-origin production frontend builds, copy `client/.env.example` to `client/.env` and set:
```env
VITE_API_BASE_URL=https://<your-backend-domain>
```

### 3. Option A — Isolated Local MongoDB Setup (Docker)
Useful when ISP CG-NAT rotates public IPs against MongoDB Atlas allowlists:
```powershell
docker run -d --name devtrack-mongo-test -p 127.0.0.1:27017:27017 mongo:8
```
Run backend against the local container without editing `server/.env`:
```powershell
cd D:\devtrack\server
$env:MONGO_URI = "mongodb://127.0.0.1:27017/devtrack_feature1_test"
npm run dev
```

### 4. Option B — MongoDB Atlas Setup
1. Ensure your current public IPv4 is allowlisted in **MongoDB Atlas -> Network Access**.
2. Set `MONGO_URI` inside `server/.env`.
3. If migrating existing legacy issues before/after enabling `DEV-###` keys, run the idempotent migration script once:
   ```powershell
   cd D:\devtrack\server
   node scripts/migrateIssueKeys.js
   ```

### 5. Run Frontend
```powershell
cd D:\devtrack\client
npm run dev
```
Open `http://localhost:5173`.

---

## Testing & Verification Status

### Reproducible Automated Test Suites (`node:test`)

```powershell
cd D:\devtrack\server

# Run all unit + integration tests (40 total)
npm test

# Run unit & isolation tests only (31 tests)
npm run test:unit

# Run real HTTP API integration tests via Supertest + MongoMemoryServer (9 tests)
npm run test:integration
```

- **Unit Tests (`npm run test:unit` — 8 suites, 31 tests, 31 passed, 0 failed):**
  - `server/test/triage.test.js` (**3 suites, 15 tests**): Default `DUPLICATE_SIMILARITY_THRESHOLD` (`0.2`), invalid env fallback (`""`, non-numeric, `0`, negative, `> 1`), custom thresholds (`0.35`, `0.5`, `1`), `SIMILARITY_THRESHOLD` invariant (`0.2`), and consistent threshold filtering across `findSimilarIssues`, `findPossibleDuplicates`, and `analyzeIssueTriage`.
  - `server/test/issueController.test.js` (**2 suites, 8 tests**): Cross-project sprint assignment integrity in `issueController.updateIssue` (blocking retained or omitted old sprints on project move, allowing destination-project sprints, unassigned/cleared moves, rejecting missing/completed sprints, preserving valid unchanged sprints) and `validateIssueQuery` search query length limits (`<= 200` chars).
  - `server/test/testIsolation.test.js` (**3 suites, 8 tests**): Verifies `dotenv` loading is skipped in `server.js` and `scripts/migrateIssueKeys.js` when `NODE_ENV=test`, `assertSafeTestMongoUri` blocks `mongodb+srv://`, `mongodb.net`, remote hosts, backslashes, and credential-authority spoofing while allowing loopback seeds, and `NODE_ENV=test` throws errors instead of exiting via `process.exit()`.
- **HTTP Integration Tests (`npm run test:integration` — 7 suites, 9 tests, 9 passed, 0 failed):**
  - `server/test/integration/api.integration.test.js` (**7 suites, 9 tests**): Exercises the real Express application (`server.js`) and real Mongoose persistence against an isolated in-memory MongoDB server across six domains:
    - **A. Issue Management (`4` tests)**: Full CRUD, lookup by `_id` & `DEV-###`, search/pagination, `400`/`404` payload validation, server-side prevention of client `issueKey` spoofing, and 6-way concurrent `POST /api/issues` uniqueness via atomic `Counter`.
    - **B. Resolution Tracking (`1` test)**: `resolvedAt` null on creation, populated and persisted on `done`, and cleared to `null` on reopen (`in-progress`).
    - **C. Bug Reports (`1` test)**: Structured bug report persistence, partial `environment` merges, and rejection of invalid/oversized/unknown-key/non-object payloads.
    - **D. GitHub Links (`1` test)**: Strict `https://github.com/...` validation, duplicate `409` rejection, `20`-link cap enforcement, and single-link deletion preserving remaining links.
    - **E. Conflict Protection (`1` test)**: `409` project deletion guard when issues exist, cross-project sprint checks on `POST`/`PUT`, completed-sprint creation/completion/assignment restrictions (`400`/`409`), and clean deletion after dependencies are removed.
    - **F. Activity & Comments (`1` test)**: Automatic system audit entries, whitespace comment rejection (`400`), server-controlled `type: 'comment'` enforcement, and cascade `IssueActivity` cleanup on `DELETE /api/issues/:id`.
- **Combined Reproducible Result:** **31 unit tests + 9 integration tests = 40 total tests across 15 suites (40 passed, 0 failed)**.

### Isolated MongoDB Test Architecture

All automated backend tests execute safely with **zero connection to MongoDB Atlas, production credentials, or `server/.env`**:
1. **Env Suppression (`NODE_ENV=test`)**: `server/server.js` and `server/scripts/migrateIssueKeys.js` explicitly skip `dotenv.config()` when `NODE_ENV=test`.
2. **Loopback URI Guard (`server/config/db.js`)**: `connectDB.assertSafeTestMongoUri()` rejects missing URIs, `mongodb+srv://`, `mongodb.net`, non-loopback hosts, backslashes, and credential-authority spoofing before `mongoose.connect()` can run; only `127.0.0.1`, `localhost`, and `[::1]` are accepted, and errors throw rather than calling `process.exit()`.
3. **Ephemeral Test Harness (`server/test/helpers/testDb.js`)**: Forces `NODE_ENV=test` before importing server modules, boots `MongoMemoryServer` bound strictly to `127.0.0.1`, verifies the generated URI via `assertSafeTestMongoUri()`, initializes all Mongoose model indexes (`Project`, `Sprint`, `Issue`, `IssueActivity`, `Counter`), clears all collections and cached migration state (`resetIssueKeyMigrationState()`) between tests, and disconnects/stops `mongod` cleanly in `after()`.

### GitHub Actions CI (`.github/workflows/ci.yml`)

Automated CI triggers on pushes and pull requests to `main` and `assessment-quality-improvements` using **Node.js 22** (`>=20.0.0` compatible) with read-only permissions, no production secrets, no Atlas access, and no auto-deploy steps:
- **Backend job (`server/`)**: `npm ci` -> JavaScript syntax check (`node --check`) -> `npm run test:unit` (`31` tests) -> `npm run test:integration` (`9` tests on `MongoMemoryServer`).
- **Frontend job (`client/`)**: `npm ci` -> `npm run lint` (`oxlint`) -> `npm run build` (`vite build`).

### Static & Production Build Checks
```powershell
# Backend syntax check (recursively checks all 34 server .js files, excluding node_modules)
cd D:\devtrack\server
Get-ChildItem -Recurse -Filter *.js |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
  ForEach-Object { node --check $_.FullName }

# Frontend lint & production build (oxlint: 0 warnings, 0 errors; vite build passed)
cd D:\devtrack\client
npm run lint
npm run build
```

### Historical One-Off Integration & Regression Runs (Non-Reproducible From Committed Scripts)
*(The integration runs below were executed during earlier phase milestones using temporary scripts that are **not committed** to this repository. They are recorded here as historical evidence only and are kept strictly separate from the `40` committed reproducible tests above.)*
- **Local Docker MongoDB `8.3.18` (`devtrack_feature1_test`):** Historical one-off scripts recorded **98/98** passing checks across Features 1–4 and Phases 2, 5–9, plus **2/2** standalone synthetic key-migration idempotency checks.
- **MongoDB Atlas Baseline (prior to Features 1–4):** Historical one-off scripts recorded **97/97** passing checks across Phases 2–9.

### Browser Testing Limitations
- **Automated Chrome Browser QA was unavailable (`Blocked / Not Executed`)** because Chrome remote debugging (`DevToolsActivePort`) was missing in this environment (`ENOENT ... DevToolsActivePort`).
- The seven screenshots under [Application Screenshots](#application-screenshots) were captured manually on desktop and do **not** represent automated browser test results.
- Interactive workflows (Duplicate Detection modal debouncing, Smart Triage `Analyze Issue`, elevated `IssueDetailDrawer` delete confirmation layering and `Escape` behavior, debounced search, Sprint creation/completion, Analytics date filtering) and tablet/mobile widths (`768px`, `390px`) still require manual verification in a browser.

---

## Code0 AI IDE — Practical Usage and Activities

Code0 (Frigga Labs) was used as an AI-assisted code-exploration and verification assistant during repository analysis, SLA/triage logic review, and execution of the triage unit suite. All production code fixes, Stage 1 test-isolation safeguards (`server/config/db.js`, `server/scripts/migrateIssueKeys.js`, `server/test/testIsolation.test.js`), Stage 2 `Supertest` + `MongoMemoryServer` HTTP integration tests (`server/test/helpers/testDb.js`, `server/test/integration/api.integration.test.js`), controller regression tests (`server/test/issueController.test.js`), GitHub Actions CI (`.github/workflows/ci.yml`), and final `README.md` documentation updates were implemented and verified separately using **Antigravity**.

### Activities Performed Using Code0

**1. Project Architecture Exploration**
- Inspected the workspace layout across `server/` (`config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `scripts/`, `services/`) and `client/src/` (`api/`, `components/`, `pages/`, `utils/`).
- Examined `server/package.json` (`engines >= 20.0.0`, Express/Mongoose dependencies), database connection and DNS setup (`server/config/db.js`, `server/config/dns.js`), Express route mounts (`server/server.js`), and controller-to-service layering.
- Independently verified request flow and dependencies directly against `server/server.js`, `server/routes/*.js`, `server/controllers/*.js`, and `client/src/App.jsx`.

**2. SLA Management Logic Investigation**
- Examined `server/services/slaService.js`, including priority response targets (`SLA_POLICY_HOURS`: `critical: 24h`, `high: 48h`, `medium: 120h`, `low: 240h`), `computeSlaFields()`, custom `dueDate` overrides, and `AT_RISK_RATIO` (`0.25`, capped at `24h`).
- Investigated `evaluateSla()` classification across `on-track`, `at-risk`, `breached`, and `met` states (including resolution comparisons of `resolvedAt` vs. `slaDueAt` when `status === 'done'`) and native MongoDB filtering via `buildSlaMongoFilter()`.
- Independently verified the configured SLA thresholds and deadline calculations against `server/services/slaService.js` and `server/controllers/issueController.js`.

**3. Smart Issue Triage and Duplicate Detection Review**
- Explored `server/services/triageService.js` and its deterministic weighted rules (`TRIAGE_DIMENSIONS`), confidence calculation, supporting `reasons`, and `missingFactors`.
- Reviewed Jaccard token similarity and duplicate-candidate scanning limits (`MAX_CANDIDATES = 200`, `MAX_SIMILAR_RESULTS = 5`, `MAX_DUPLICATE_LIMIT = 10`, `STOP_WORDS` normalization).
- Identified that `findSimilarIssues()` still referenced hard-coded `SIMILARITY_THRESHOLD` (`0.2`) rather than `DUPLICATE_SIMILARITY_THRESHOLD` used by `findPossibleDuplicates()`. (The production fix unifying on `DUPLICATE_SIMILARITY_THRESHOLD` was implemented separately afterward.)

**4. Test Execution and Verification (`server/test/triage.test.js`)**
- Inspected `server/package.json` and `server/test/` to review `node:test` configuration and triage coverage.
- Executed the triage unit test suite (`server/test/triage.test.js`) through the integrated terminal and observed **15 passing tests** across threshold configuration, invalid env fallback, and similarity-matching consistency (`3 suites, 15 tests, 0 failed`).
- Independently verified the terminal output and assertions directly rather than treating AI summaries as proof of correctness.

### Observed Limitations & Unsuccessful Attempts
- **Incomplete README Editing Attempt:** An earlier attempt to update `README.md` with Code0 produced an incomplete edit and was discarded/restored so existing project documentation, screenshots, and deployment links remained intact.
- **Scope Boundary:** Code0 did **not** author or implement Stage 1 test-isolation safeguards, Stage 2 HTTP integration tests (`Supertest` + `MongoMemoryServer`), `issueController.test.js`, production fixes, or GitHub Actions CI (`.github/workflows/ci.yml`); those were implemented and verified separately using **Antigravity**.

### Independent Verification

Code0 served strictly as an exploration and verification assistant, not as the final authority. Every observation and test result was verified directly against source files and terminal runs, while all implementation, test-isolation hardening, integration testing, CI setup, and final README updates were completed and verified using **Antigravity**.

---

## Assessment Requirement Mapping

| Frigga Cloud Requirement | Repository Implementation & Documentation | Current Verification / Status |
|---|---|---|
| Functional MERN application | React 19 + Vite (`client/`), Express 5 + Node.js (`server/`), Mongoose 9 / MongoDB | `npm run build` (`47` modules) and `node --check` (`34` files) pass locally and in GitHub Actions CI. |
| Practical engineering workflows | Projects, Issues (`DEV-###` keys), Bug Reports, Duplicate Detection, Timeline & Comments, SLA, Sprints, Smart Triage, Analytics, GitHub Links | Core API workflows verified via `9` HTTP integration tests (`Supertest` + `MongoMemoryServer`) and `31` unit tests; interactive/responsive UI flows require manual browser verification. |
| Code quality & maintainable architecture | Separate `routes/`, `controllers/`, `services/`, `middleware/`, `models/`; modular `client/src/api/`, `components/`, `pages/`, `utils/` | `oxlint` passes with `0` warnings / `0` errors; `npm test` (`40/40`: `31` unit + `9` integration) passes. |
| API & database integration | REST endpoints under `/api/*`, Mongoose schemas/indexes, MongoDB `$facet` / `$lookup` analytics, atomic `Counter` allocation | Verified via `9` HTTP integration tests against isolated `MongoMemoryServer` plus prior local Docker validation; backend hosted on Render with MongoDB Atlas. |
| Validation & error handling | `validationMiddleware.js`, `errorMiddleware.js`, `400`/`404`/`409` JSON error schema without production stack leaks | Verified in unit tests (`issueController.test.js`) and HTTP integration tests (`api.integration.test.js`). |
| Testing & bug fixing | Reproducible `node:test` unit suites (`triage.test.js`, `issueController.test.js`, `testIsolation.test.js`), isolated HTTP integration suite (`api.integration.test.js`), GitHub Actions CI (`.github/workflows/ci.yml`), threshold/sprint/search/UI fixes | `40/40` automated backend tests pass (`31` unit + `9` integration); browser smoke QA still needed for interactive UI fixes. |
| Documentation & Known Limitations | Comprehensive root `README.md`, `client/README.md`, `.env.example` templates, `7` desktop screenshots, transparent limitations | Complete with live demo and backend API links. |
| Mandatory Code0 usage (`3–5` activities) | Documented Code0 practical usage log (`4` activities + limitations) above | Documented honestly with Antigravity work separated and zero fabricated prompts/commits. |
| Public GitHub & Demonstration link | Public repo: [vyshnavichaganti/devtrack](https://github.com/vyshnavichaganti/devtrack) | Live frontend: [client-pi-three-75.vercel.app](https://client-pi-three-75.vercel.app/) · Backend API: [devtrack-api-625p.onrender.com](https://devtrack-api-625p.onrender.com) |

---

## Production Deployment Architecture

- **Live Frontend Demo (Vercel):** [https://client-pi-three-75.vercel.app/](https://client-pi-three-75.vercel.app/)
- **Production Backend API (Render):** [https://devtrack-api-625p.onrender.com](https://devtrack-api-625p.onrender.com)
- **Production Database:** **MongoDB Atlas**

DevTrack Pro uses split production hosting (**Vercel** for `client/`, **Render** for `server/`, and **MongoDB Atlas** for persistence):
1. **Backend on Render (`server/`)**: Root Directory `server`, Build `npm install`, Start `npm start` (`node server.js`, `engines.node >= 20.0.0`), Health Check Path `/api/health/ready`. Required env vars: `NODE_ENV=production`, `MONGO_URI` (MongoDB Atlas URI), `CLIENT_URL=https://client-pi-three-75.vercel.app` (optional `NODE_VERSION=24.15.0`). Allowlist Render's outbound egress IPs in **MongoDB Atlas -> Network Access**.
2. **Frontend on Vercel (`client/`)**: Framework Preset `Vite`, Root Directory `client`, Build `npm run build`, Output Directory `dist`. Required env var: `VITE_API_BASE_URL=https://devtrack-api-625p.onrender.com`.

---

## Known Limitations

- **No Authentication or Authorization**: `assignee` and comment `author` are free-text display names; user accounts, login, and role-based access control are out of scope.
- **Deterministic / Rule-Based Smart Triage**: Priority scoring and confidence use transparent regex keyword weights (`7` dimensions) rather than external AI APIs, LLMs, or trained ML models.
- **Rule-Based Duplicate Detection**: Duplicate suggestions compute normalized Jaccard token similarity across up to the latest `200` issues; no semantic embeddings or AI search are used.
- **Manual GitHub Links Only**: GitHub PR/Commit URLs and statuses (`open`, `merged`, `closed`, `unknown`) are entered manually with strict URL validation—there is no GitHub OAuth, webhooks, or live API synchronization.
- **`100`-Issue Cap on Overview / Board Views**: `DashboardPage` lists/charts, `KanbanPage`, and `ProjectsPage` / `ProjectDetailModal` issue counts fetch via `GET /api/issues?limit=100`, whereas `GET /api/analytics` aggregates across the full database.
- **Single-Node In-Memory Rate Limiter**: `createRateLimiter` (`server/middleware/securityMiddleware.js`) stores counters in memory for a single Node.js instance (`300` API req / 15m, `60` triage req / 15m) and resets on server restart/spin-down.
- **Automated Browser E2E Limitation**: Automated Chrome DevTools browser QA was blocked (`DevToolsActivePort` unavailable); manual browser checks of recent interactive fixes and responsive breakpoints remain recommended. Free-tier Render instances may also experience cold-start latency after inactivity.
