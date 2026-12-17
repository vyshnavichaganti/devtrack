# DevTrack Pro — Frontend (`client/`)

React + Vite single-page application for **DevTrack Pro**.

## Stack

- React `^19.3.1`
- Vite `^8.4.3` (`@vitejs/plugin-react` `^6.3.1`)
- Oxlint `^1.97.0`
- Native `fetch` wrapper ([`src/api/apiClient.js`](src/api/apiClient.js))

## Structure

- `src/pages/` — `DashboardPage`, `ProjectsPage`, `SprintsPage`, `IssuesPage`, `KanbanPage`, `AnalyticsPage`
- `src/components/` — `Sidebar`, `TopBar`, `FilterBar`, `Modal`, `IssueFormModal` (Structured Bug Reports, Duplicate Detection, Smart Triage), `IssueDetailDrawer` (Development Links, Bug Report Details, Activity Timeline & Comments), `ProjectFormModal`, `ProjectDetailModal`, `SprintFormModal`, `SlaBadge`, `StatusBadge`, `Toast`, `ConfirmDialog`
- `src/api/` — Typed fetch helpers per resource (`healthApi`, `projectApi`, `issueApi`, `activityApi`, `sprintApi`, `triageApi`, `analyticsApi`)
- `src/constants/` — Shared issue status/priority/SLA/story-point options
- `src/utils/` — Date and SLA countdown formatting

## Scripts

```powershell
cd D:\devtrack\client
npm install
npm run dev      # Starts Vite on http://localhost:5173 (proxies /api -> http://localhost:5000)
npm run lint     # Runs oxlint
npm run build    # Outputs production bundle to dist/
npm run preview  # Previews production dist/ build
```

## Environment Variables

- Optional in local dev (`vite.config.js` proxies `/api` to `http://localhost:5000`).
- Required for cross-origin production deployments (see `.env.example`):

```env
VITE_API_BASE_URL=https://<your-backend-domain>
```
