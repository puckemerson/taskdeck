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
│   ├── index.js      # Hono app + server bootstrap
│   ├── db.js         # All DB access (swap this file to change backend)
│   └── routes/       # API route modules
├── public/           # Static frontend
│   ├── index.html
│   ├── app.js
│   └── styles.css
└── package.json
```

DB lives at `/home/wlifferth/.openclaw/workspace/taskdeck.db` (outside the repo, inside the workspace so it travels with `rsync`).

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

## Backup
Database is a single SQLite file at `/home/wlifferth/.openclaw/workspace/taskdeck.db`.
Any `rsync` of the workspace carries it. For a safe snapshot while running:
```
sqlite3 /home/wlifferth/.openclaw/workspace/taskdeck.db ".backup /tmp/taskdeck-backup.db"
```
