# DevTrack Pro — Intelligent Engineering Operations Platform

DevTrack Pro is a full-stack MERN engineering issue tracker and operations workspace designed to manage projects, sprints, issues, structured bug reports, SLA deadlines, activity timelines, deterministic issue triage, duplicate detection, engineering analytics, and manual GitHub link references.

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

Manual desktop screenshots captured from the live local DevTrack workspace (`DevTrack Platform`, `DEV-213`–`DEV-217`):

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

---

## Project Structure

```text
devtrack/
├── .gitignore                        # Excludes .env*, node_modules, dist, logs, .sf/
├── README.md
├── client/                           # React + Vite SPA
│   ├── .env.example                  # Optional VITE_API_BASE_URL example
│   ├── index.html
│   ├── package.json
│   ├── README.md
│   ├── vite.config.js                # Dev proxy: /api -> http://localhost:5000
│   └── src/
│       ├── api/                      # apiClient, healthApi, projectApi, issueApi, activityApi, sprintApi, triageApi, analyticsApi
│       ├── components/               # Sidebar, TopBar, FilterBar, Modal, IssueFormModal, IssueDetailDrawer, TriagePanel, SlaBadge, etc.
│       ├── constants/                # Shared issue/sprint/SLA option constants
│       ├── pages/                    # DashboardPage, ProjectsPage, SprintsPage, IssuesPage, KanbanPage, AnalyticsPage
│       └── utils/                    # Date & SLA countdown formatters
└── server/                           # Express + Mongoose REST API
    ├── .env.example                  # Backend env template (no real credentials)
    ├── package.json
    ├── server.js                     # Express app, CORS allowlist, security headers, rate limiters, route mounts
    ├── config/
    │   ├── db.js                     # Mongoose connection with IPv4 socket preference
    │   └── dns.js                    # Dynamic DNS lookup workaround when Node defaults to 127.0.0.1
    ├── controllers/                  # health, project, issue, activity, sprint, triage, analytics
    ├── middleware/                   # securityMiddleware, validationMiddleware, errorMiddleware
    ├── models/                       # Project, Issue, IssueActivity, Sprint, Counter
    ├── routes/                       # Express routers under /api/*
    ├── scripts/
    │   └── migrateIssueKeys.js       # Non-destructive, idempotent DEV-1xx backfill script
    ├── services/                     # issueKeyService, githubLinkService, slaService, triageService
    └── test/
        └── triage.test.js            # Node built-in unit tests (node:test) for similarity thresholds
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

### Unit Tests (Node.js Built-In Test Runner)
```powershell
cd D:\devtrack\server
npm test
```
- **Coverage (`server/test/triage.test.js`):** Exercises `DUPLICATE_SIMILARITY_THRESHOLD`, `findSimilarIssues`, `findPossibleDuplicates`, and `analyzeIssueTriage` with stubbed `Issue.find` queries (zero database/network dependency):
  - Default `DUPLICATE_SIMILARITY_THRESHOLD` (`0.2`) and invalid env fallback (unset, `""`, non-numeric, `0`, negative, `> 1` -> `0.2`)
  - Custom valid thresholds (`0.35`, `0.5`, `1`) while `SIMILARITY_THRESHOLD` remains `0.2`
  - Consistent `0.35` threshold filtering and `0.2` invalid-env fallback across `findSimilarIssues`, `findPossibleDuplicates`, and `analyzeIssueTriage`
- **Latest Result:** **3 suites, 15 tests, 15 passed, 0 failed** (`npm test`).

### Static & Build Commands
```powershell
# Backend syntax check (recursively checks all 30 server .js files, excluding node_modules)
cd D:\devtrack\server
Get-ChildItem -Recurse -Filter *.js |
  Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
  ForEach-Object { node --check $_.FullName }

# Frontend lint & production build (oxlint: 0 warnings, 0 errors; vite build passed)
cd D:\devtrack\client
npm run lint
npm run build
```

### Verified Automated API, Concurrency & Regression Results
Executed sequentially against the **isolated local Docker MongoDB `8.3.18`** database (`devtrack_feature1_test`):

| Suite | Scope | Passed | Failed |
|---|---|---:|---:|
| Feature 1 | Unique `DEV-101` keys, offline validation, 6-way concurrency & API | 8 | 0 |
| Feature 2 | Structured Bug Reports schema, partial merge, validation | 10 | 0 |
| Feature 3 | Duplicate Detection (`POST /api/issues/duplicates`) & limits | 10 | 0 |
| Feature 4 | GitHub PR/Commit Links CRUD, strict HTTPS/host validation, 20-link cap | 13 | 0 |
| Phase 9 | Analytics aggregation pipelines & filters | 5 | 0 |
| Phase 8 | Rule-based Smart Triage & similar issue detection | 7 | 0 |
| Phase 7 | Sprint management, progress & completion rules | 7 | 0 |
| Phase 6 | SLA deadlines & native MongoDB `$expr` filtering | 7 | 0 |
| Phase 5 | Issue activity timeline, comments & `resolvedAt` | 9 | 0 |
| Phase 2 | Core Project/Issue CRUD & persistence across server restart | 22 | 0 |
| **Total** | **Combined automated local suite** | **98** | **0** |

*(Feature 1 standalone local migration + idempotency verification also passed `2/2` on synthetic legacy records prior to the combined runs. Earlier baseline QA against MongoDB Atlas passed `97/97` across Phases 2–9 prior to Features 1–4.)*

### Browser QA Status
- **Automated Chrome Browser QA is currently blocked (`Not Executed`)** because Chrome remote debugging (`DevToolsActivePort`) was unavailable in this environment (`ENOENT ... DevToolsActivePort`).
- End-to-end UI workflows, stacked drawer/modal focus (`Escape`), and responsive layouts (`1440px`, `768px`, `390px`) require manual browser verification; desktop screenshots of the seven main views are included in [Application Screenshots](#application-screenshots).

---

## Deployment Instructions

DevTrack Pro supports split deployment (e.g., **Render / Railway** for `server/` and **Vercel / Netlify** for `client/`):
1. **Backend (`server/`)**: Build `npm install`, Start `npm start`, Health check `/api/health/ready`, Env vars: `NODE_ENV=production`, `PORT`, `MONGO_URI`, `CLIENT_URL=https://<frontend-domain>`. Allowlist backend egress IPs in Atlas Network Access.
2. **Frontend (`client/`)**: Build `npm run build`, Output `dist`, Env var: `VITE_API_BASE_URL=https://<backend-domain>`.

---

## Known Limitations

- **Deterministic / Non-AI Triage & Duplicate Detection**: Uses transparent keyword rules and Jaccard token overlap across the latest 200 issues—no AI/LLM or semantic embeddings.
- **Manual GitHub Links**: PR/Commit URLs and statuses are stored manually without GitHub OAuth, webhooks, or live status sync.
- **No Authentication**: `assignee` and `author` are display-name strings; multi-user auth/RBAC is out of scope.
- **Dashboard / Kanban Cap**: Dashboard/Kanban views fetch up to `limit=100` issues via `GET /api/issues?limit=100`, while `GET /api/analytics` aggregates across the full database.
- **Single-Node Rate Limiter**: `createRateLimiter` stores counters in memory (`server/middleware/securityMiddleware.js`).
