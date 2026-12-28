# Job Tracker

Personal project and time tracking tool for freelancers. Track projects, tasks, and hours — then generate invoices.

## Features

- **Projects** — track clients, rates (hourly or fixed), and status
- **Tasks** — sortable table across all projects, or filtered per-project with the same UI
- **Time Entries** — log hours per project, associate with specific tasks
- **Timesheets** — weekly view of logged hours across projects
- **Expenses** — track project-related costs with category tagging
- **Mileage** — log trips with from/to addresses; driving distance is auto-calculated via OpenRouteService and multiplied by the IRS standard mileage rate ($0.70/mi for 2026)
- **Invoices** — generate invoices from logged time and expenses
- **Notes** — rich-text notes panel per project
- **Business & Profile** — store your business info, default tax rate, and payment instructions used on invoices
- **Opportunities** — saved web searches for job listings, each checked live and scored by Claude against what you want (see below)

## Requirements

- [Node.js](https://nodejs.org/) 20+
- [npm](https://docs.npmjs.com/) 10+
- PostgreSQL 14+ — either local (Homebrew) or via Docker
- [OpenRouteService API key](https://openrouteservice.org/dev/#/login) — free, no credit card required (needed for mileage route calculation)

## Setup

### 1. Clone and install

```bash
git clone https://github.com/bhdoggett/job-tracker.git
cd job-tracker
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your database credentials (see the two options below).

#### ORS API key (required for mileage)

Mileage route calculation uses [OpenRouteService](https://openrouteservice.org/dev/#/login). Sign up for a free account (no credit card), copy your API key, and add it to `client/.env`:

```bash
echo "VITE_ORS_API_KEY=your_key_here" > client/.env
```

Without this key the mileage form still works — the Calculate Route button is disabled, but you can type miles in manually.

### 3. Start PostgreSQL

**Option A — Local Postgres (Homebrew on macOS)**

```bash
brew install postgresql@14
brew services start postgresql@14
psql -d postgres -c "CREATE DATABASE job_tracker;"
```

Set your `.env`:
```
DATABASE_URL=postgresql://YOUR_MACOS_USERNAME@localhost:5432/job_tracker
PORT=3001
```

**Option B — Docker**

Requires [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up -d
```

Set your `.env`:
```
DATABASE_URL=postgresql://job_tracker:job_tracker@localhost:5432/job_tracker
PORT=3001
```

The Docker Compose file starts Postgres only — the app itself runs natively.

### 4. Run migrations

```bash
npm run db:migrate
```

### 5. Start the app

```bash
npm run dev
```

- Backend: http://localhost:3001
- Frontend: http://localhost:5173

## Agent API

Coding agents can log follow-up tasks onto a job by git repo. Link a repo to a job by opening the job, clicking **Edit**, and adding it under **Repos** (one per line; `owner/name` or any git remote URL). Agent-added tasks show a "by {agent}" badge and link back to their source PR or branch.

`POST /api/agent/tasks`

| Field | Required | Notes |
|---|---|---|
| `repo` | one of `repo` / `project` | `owner/name` or git remote URL; matched case-insensitively, host ignored |
| `project` | one of `repo` / `project` | active project name, matched case-insensitively (for agents without a repo, e.g. meeting notes) |
| `title` | yes | 1–255 chars |
| `createdBy` | yes | name of the agent adding the task |
| `description` | no | markdown ok |
| `status` | no | `todo` (default), `in_progress`, `done` |
| `dueDate` | no | `YYYY-MM-DD` |
| `sourceRef` | no | PR URL, branch, or commit |
| `prUrl` | no | full GitHub or Bitbucket PR web URL; links the task to that PR as "found in" |
| `prKind` | no | `origin` (default, "found in") or `work`: the task is the PR's work, so Today stops listing the PR |

Responses: `201 { task, project, pullRequest }` (plus `prError` when the PR couldn't be linked), `400 { error, fields }` (including both or neither of `repo`/`project`), `404` repo not linked or no active project with that name, `409` more than one match.

`GET /api/agent/projects?repo=<repo>` returns the job a repo resolves to. `GET /api/agent/projects` with no query lists active projects.

`GET /api/agent/tasks?repo=<repo>` or `?project=<name>` lists a job's tasks, plus `unlinkedPrs`: the job's PRs that Today lists as needing a task. `POST /api/agent/tasks/:id/pull-requests` with `{ repo, prUrl }` links an existing task to a PR as its work. `PATCH /api/agent/tasks/:id` with `{ repo | project, status }` sets a task's status (`todo`, `in_progress` or `done`) without logging time. `POST /api/agent/time-entries` logs hours the user reports against a repo's job (see the skill for the body).

The server listens on `PORT` from `.env` (default `3001`; the Electron app and Vite proxy expect `3300`). For Claude Code, a `jobz-followup` skill in `~/.claude/skills/` teaches agents when and how to call this.

## Opportunities

The Opportunities tab runs saved job searches, opens every listing to check it is still open, and asks Claude how well each one fits you. It replaces the swamp `job-search` workflow and keeps its rules.

1. Add `ANTHROPIC_API_KEY` to `.env` (search and scoring), and optionally `EXA_API_KEY` (search only; finds more listings than Claude's web search). Restart the backend.
2. Open **Opportunities → Settings**. Add searches and describe yourself, or click **Import** to fill them in from `~/.swamp/workspaces/job-search/workflows/workflow-job-search.yaml`. Save.
3. Click **Search now**. A run takes a few minutes; the page updates when it finishes.

How a listing is judged:

- **Live check**: a listing is *open* only with positive evidence (a recent `datePosted` in the page's JobPosting data and no closure notice). A 404, a passed `validThrough` or a "no longer accepting applications" notice makes it *closed*. Anything else (blocked pages, no date) is *unconfirmed*.
- **Fit rules**: cheap regex rules reject senior roles, internships, non-software titles, clearance work, ad tech and listings asking for 3+ years.
- **Claude's score**: Claude answers eight yes/no questions as probabilities (impact, creative work, values fit, resume fit, location, single posting, attention business, values conflict). The fit score weighs impact or creative work 50%, values 20% and resume 30%. Location, single posting, attention business and values conflict are hard gates: a listing that fails one is hidden whatever its score.

Listings live in tabs: **To look at**, **Saved**, **Applied** and **Hidden** (closed, rejected, gated or dismissed, each with its reason). **Recheck** fetches the listings still showing again without searching; **Re-score all** (in Settings) asks Claude again after you change your profile. Searches repeat on their own every *N* days (Settings; 0 turns it off). Each run's log is under **log** next to the last-run line.

Scoring uses `claude-opus-5-6`, which needs 30-day data retention on the Anthropic account.

## Database commands

| Command | Description |
|---------|-------------|
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:generate` | Generate a new migration from schema changes |
| `npm run db:studio` | Open Drizzle Studio (visual DB browser) |
| `npm run db:push` | Push schema directly without a migration file (dev only) |

## Stack

- **Frontend:** Vite, React, TypeScript, CSS Modules
- **Backend:** Hono, TypeScript
- **Database:** PostgreSQL, Drizzle ORM
- **Monorepo:** npm workspaces (`client`, `backend`, `packages/shared`)

## Project structure

```
client/src/
  components/     # Shared UI — TasksTable, Badge, Button, Modal, etc.
  pages/          # One file per route
  api/            # Typed fetch wrappers per resource
backend/src/
  routes/         # Hono route handlers
  db/
    schema/       # Drizzle table definitions
    migrations/   # Generated SQL migrations
packages/shared/  # Types shared between frontend and backend
```
