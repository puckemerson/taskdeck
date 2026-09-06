# Taskdeck

Lightweight task manager for Will and his agents. Runs on Pascal, reachable over Tailscale.

## Stack
- Node.js 22, ES modules
- Hono (via `@hono/node-server`)
- better-sqlite3
- Vanilla JS + CSS frontend

## Layout
```
taskdeck/
├── src/
│   ├── index.js           # Hono app, routes, and server bootstrap
│   ├── db.js              # All DB access (swap this file to change backend)
│   └── health-monitor.js  # 30s health poller
├── public/                # Static frontend
│   ├── index.html
│   ├── app.js
│   └── styles.css
└── package.json
```

DB default path is `projects/taskdeck/taskdeck.db`. Override with `DB_PATH`. The workspace-root path in older docs is stale.

## Run locally
```
npm install
PORT=3117 DB_PATH=./taskdeck.db npm run dev
```

## Production (Pascal)
Managed by systemd user unit `taskdeck.service`:
```
systemctl --user status taskdeck
journalctl --user -u taskdeck -f
```

Listens on `0.0.0.0:3117`. Reachable locally and over Tailscale at
`http://pascal.tail22fe52.ts.net:3117`. Do NOT open port 3117 on the public internet.

## API overview
- `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:id`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id`
- `GET /api/tasks`, `POST /api/tasks`, `GET /api/tasks/:id`, `PATCH /api/tasks/:id`
- `POST /api/tasks/:id/status`, `POST /api/tasks/:id/comments`
- `POST /api/tasks/:id/blockers`, `DELETE /api/tasks/:id/blockers/:blocker_task_id`
- Agent helpers: `POST /api/agent/claim`, `POST /api/agent/complete`, `POST /api/agent/fail`

## Health Monitoring

Taskdeck includes a health monitoring system that polls service endpoints every 30 seconds.

### Setup Health Checks

Add a health check URL to a project:
```bash
curl -X POST http://localhost:3117/api/projects/1/health-check \
  -H "Content-Type: application/json" \
  -d '{"url": "http://localhost:3000/health"}'
```

### Run the Monitor

```bash
npm run health-monitor
```

Or as a systemd service (recommended for production):
```bash
systemctl --user start taskdeck-health-monitor
```

### View Health Status

```bash
curl http://localhost:3117/api/health-checks
```

See `/home/wlifferth/.openclaw/workspace/docs/health-check-spec.md` for the full specification.

## Backup
Database is a single SQLite file at `projects/taskdeck/taskdeck.db` (or `$DB_PATH`).
Any `rsync` of the workspace carries it. For a safe snapshot while running:
```
sqlite3 /home/wlifferth/.openclaw/workspace/projects/taskdeck/taskdeck.db ".backup /tmp/taskdeck-backup.db"
```
