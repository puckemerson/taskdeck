// db.js - All DB access lives here. Route handlers call these functions,
// never raw SQL. Swap this file to change backends.
import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_PATH = process.env.DB_PATH
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'taskdeck.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---- Schema -----------------------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  repo_urls_json TEXT,
  deployment_urls_json TEXT,
  roadmap_markdown TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'not_started',
  assigned_to TEXT,
  sub_agent_session_key TEXT,
  last_heartbeat_at INTEGER,
  blocker_notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  depends_on_task_id INTEGER,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (depends_on_task_id) REFERENCES tasks(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS task_blocks (
  blocked_task_id INTEGER NOT NULL,
  blocker_task_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocked_task_id, blocker_task_id),
  FOREIGN KEY (blocked_task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (blocker_task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  from_value TEXT,
  to_value TEXT,
  actor TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_task_events_task ON task_events(task_id);
`);

// ---- Health Check Schema ----------------------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS health_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  status TEXT,
  response_time_ms INTEGER,
  last_check_at INTEGER,
  last_success_at INTEGER,
  error_count_24h INTEGER DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS health_check_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  response_time_ms INTEGER,
  error TEXT,
  checked_at INTEGER NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_health_checks_project ON health_checks(project_id);
CREATE INDEX IF NOT EXISTS idx_health_history_project_time ON health_check_history(project_id, checked_at DESC);
`);

// ---- Migrations (safe ALTER TABLE for existing DBs) ------------------------
function columnExists(table, col) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(r => r.name === col);
}
if (!columnExists('tasks', 'last_heartbeat_at')) {
  db.exec('ALTER TABLE tasks ADD COLUMN last_heartbeat_at INTEGER');
}
if (!columnExists('tasks', 'depends_on_task_id')) {
  db.exec('ALTER TABLE tasks ADD COLUMN depends_on_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL');
}
if (!columnExists('projects', 'health_check_url')) {
  db.exec('ALTER TABLE projects ADD COLUMN health_check_url TEXT');
}

// ---- Helpers ----------------------------------------------------------------
const now = () => Date.now();

function slugify(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'project';
}

function uniqueSlug(base) {
  let slug = base;
  let i = 2;
  while (db.prepare('SELECT 1 FROM projects WHERE slug = ?').get(slug)) {
    slug = `${base}-${i++}`;
  }
  return slug;
}

function jsonOrNull(v) {
  if (v == null) return null;
  try { return JSON.parse(v); } catch { return null; }
}

function serializeProject(row) {
  if (!row) return null;
  return {
    ...row,
    repo_urls: jsonOrNull(row.repo_urls_json) ?? [],
    deployment_urls: jsonOrNull(row.deployment_urls_json) ?? [],
  };
}

export const VALID_STATUSES = ['not_started', 'in_progress', 'blocked', 'out_for_review', 'done'];
export const VALID_PROJECT_STATUSES = ['active', 'archived', 'paused'];

// ---- Projects ---------------------------------------------------------------
export function listProjects({ status } = {}) {
  const rows = status
    ? db.prepare('SELECT * FROM projects WHERE status = ? ORDER BY updated_at DESC').all(status)
    : db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all();
  return rows.map(serializeProject);
}

export function getProject(id) {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  return serializeProject(row);
}

export function getProjectWithCounts(id) {
  const project = getProject(id);
  if (!project) return null;
  const counts = db.prepare(`
    SELECT status, COUNT(*) as count FROM tasks WHERE project_id = ? GROUP BY status
  `).all(id);
  const statusCounts = Object.fromEntries(VALID_STATUSES.map(s => [s, 0]));
  for (const c of counts) statusCounts[c.status] = c.count;
  
  // Include health check data
  const healthCheck = getHealthCheck(id);
  
  return { ...project, task_counts: statusCounts, health_check: healthCheck };
}

export function createProject({ name, description = null, repo_urls = [], deployment_urls = [], roadmap_markdown = null }) {
  if (!name || !name.trim()) throw httpErr(400, 'name required');
  const slug = uniqueSlug(slugify(name));
  const ts = now();
  const info = db.prepare(`
    INSERT INTO projects (name, slug, description, repo_urls_json, deployment_urls_json, roadmap_markdown, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `).run(
    name.trim(),
    slug,
    description,
    JSON.stringify(repo_urls || []),
    JSON.stringify(deployment_urls || []),
    roadmap_markdown,
    ts,
    ts
  );
  return getProject(info.lastInsertRowid);
}

export function updateProject(id, patch) {
  const existing = getProject(id);
  if (!existing) return null;
  const fields = [];
  const values = [];
  if (patch.name !== undefined) { fields.push('name = ?'); values.push(patch.name); }
  if (patch.slug !== undefined) {
    const slug = String(patch.slug).trim();
    if (!slug) throw httpErr(400, 'slug must be non-empty');
    const taken = db.prepare('SELECT id FROM projects WHERE slug = ? AND id != ?').get(slug, id);
    if (taken) throw httpErr(409, `slug already in use: ${slug}`);
    fields.push('slug = ?'); values.push(slug);
  }
  if (patch.description !== undefined) { fields.push('description = ?'); values.push(patch.description); }
  if (patch.repo_urls !== undefined) { fields.push('repo_urls_json = ?'); values.push(JSON.stringify(patch.repo_urls || [])); }
  if (patch.deployment_urls !== undefined) { fields.push('deployment_urls_json = ?'); values.push(JSON.stringify(patch.deployment_urls || [])); }
  if (patch.roadmap_markdown !== undefined) { fields.push('roadmap_markdown = ?'); values.push(patch.roadmap_markdown); }
  if (patch.health_check_url !== undefined) { fields.push('health_check_url = ?'); values.push(patch.health_check_url); }
  if (patch.status !== undefined) {
    if (!VALID_PROJECT_STATUSES.includes(patch.status)) throw httpErr(400, `invalid project status: ${patch.status}`);
    fields.push('status = ?'); values.push(patch.status);
  }
  if (!fields.length) return existing;
  fields.push('updated_at = ?'); values.push(now());
  values.push(id);
  db.prepare(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  return getProject(id);
}

export function archiveProject(id) {
  return updateProject(id, { status: 'archived' });
}

// ---- Tasks ------------------------------------------------------------------
export function listTasks({ project_id, status, assigned_to } = {}) {
  const clauses = [];
  const values = [];
  if (project_id !== undefined) { clauses.push('project_id = ?'); values.push(project_id); }
  if (status) { clauses.push('status = ?'); values.push(status); }
  if (assigned_to) { clauses.push('assigned_to = ?'); values.push(assigned_to); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  return db.prepare(`SELECT * FROM tasks ${where} ORDER BY updated_at DESC`).all(...values);
}

export function getTask(id) {
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
}

export function getTaskDependencyStatus(id) {
  const task = getTask(id);
  if (!task) return { ok: false, reason: 'task not found' };
  if (!task.depends_on_task_id) return { ok: true, task, dependency: null };
  const dep = getTask(task.depends_on_task_id);
  if (!dep) return { ok: false, reason: `dependency task ${task.depends_on_task_id} not found`, task, dependency: null };
  const ready = dep.status === 'done';
  return {
    ok: ready,
    task,
    dependency: dep,
    reason: ready ? null : `dependency task ${dep.id} is ${dep.status}`,
  };
}

export function getTaskDetail(id) {
  const task = getTask(id);
  if (!task) return null;
  const blockers = db.prepare(`
    SELECT t.* FROM tasks t
    JOIN task_blocks tb ON tb.blocker_task_id = t.id
    WHERE tb.blocked_task_id = ?
    ORDER BY t.updated_at DESC
  `).all(id);
  const blocking = db.prepare(`
    SELECT t.* FROM tasks t
    JOIN task_blocks tb ON tb.blocked_task_id = t.id
    WHERE tb.blocker_task_id = ?
    ORDER BY t.updated_at DESC
  `).all(id);
  const events = db.prepare(`
    SELECT * FROM task_events WHERE task_id = ? ORDER BY created_at ASC, id ASC
  `).all(id);
  return { ...task, blockers, blocking, events };
}

export function createTask({ project_id = null, title, description = null, assigned_to = null, depends_on_task_id = null, actor = 'human' }) {
  if (!title || !title.trim()) throw httpErr(400, 'title required');
  if (project_id != null) {
    const p = getProject(project_id);
    if (!p) throw httpErr(400, `project_id ${project_id} not found`);
  }
  if (depends_on_task_id != null) {
    const dep = getTask(depends_on_task_id);
    if (!dep) throw httpErr(400, `depends_on_task_id ${depends_on_task_id} not found`);
    if (project_id != null && dep.project_id !== project_id) {
      throw httpErr(400, 'dependency must be in the same project');
    }
  }
  const ts = now();
  const info = db.prepare(`
    INSERT INTO tasks (project_id, title, description, status, assigned_to, depends_on_task_id, created_at, updated_at)
    VALUES (?, ?, ?, 'not_started', ?, ?, ?, ?)
  `).run(project_id, title.trim(), description, assigned_to, depends_on_task_id, ts, ts);
  const id = info.lastInsertRowid;
  logEvent(id, { event_type: 'created', actor, to_value: 'not_started', note: title.trim() });
  if (assigned_to) {
    logEvent(id, { event_type: 'assigned', actor, to_value: assigned_to });
  }
  return getTask(id);
}

export function updateTask(id, patch, { actor = 'human' } = {}) {
  const existing = getTask(id);
  if (!existing) return null;
  const fields = [];
  const values = [];
  if (patch.title !== undefined) { fields.push('title = ?'); values.push(patch.title); }
  if (patch.description !== undefined) { fields.push('description = ?'); values.push(patch.description); }
  if (patch.project_id !== undefined) { fields.push('project_id = ?'); values.push(patch.project_id); }
  if (patch.assigned_to !== undefined) {
    fields.push('assigned_to = ?'); values.push(patch.assigned_to);
    if (patch.assigned_to !== existing.assigned_to) {
      logEvent(id, { event_type: 'assigned', actor, from_value: existing.assigned_to, to_value: patch.assigned_to });
    }
  }
  if (patch.depends_on_task_id !== undefined) {
    if (patch.depends_on_task_id === id) throw httpErr(400, 'task cannot depend on itself');
    if (patch.depends_on_task_id != null) {
      const dep = getTask(patch.depends_on_task_id);
      if (!dep) throw httpErr(400, `depends_on_task_id ${patch.depends_on_task_id} not found`);
      const projectId = patch.project_id !== undefined ? patch.project_id : existing.project_id;
      if (projectId != null && dep.project_id !== projectId) throw httpErr(400, 'dependency must be in the same project');
    }
    fields.push('depends_on_task_id = ?'); values.push(patch.depends_on_task_id);
  }
  if (!fields.length) return existing;
  fields.push('updated_at = ?'); values.push(now());
  values.push(id);
  db.prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  return getTask(id);
}

// Status update with validation + event log
export function updateTaskStatus(id, status, { actor = 'human', sub_agent_session_key = null, blocker_notes = null, note = null, requireSessionKey = false } = {}) {
  if (!VALID_STATUSES.includes(status)) throw httpErr(400, `invalid status: ${status}`);
  const existing = getTask(id);
  if (!existing) return null;

  // If this is an agent operation, verify the session key matches the one that claimed the task
  if (requireSessionKey) {
    if (!sub_agent_session_key) throw httpErr(400, 'sub_agent_session_key required');
    if (existing.sub_agent_session_key && existing.sub_agent_session_key !== sub_agent_session_key) {
      throw httpErr(403, 'sub_agent_session_key mismatch');
    }
  }

  // Loose validation: 'done' only allowed from out_for_review unless human overrides
  if (status === 'done' && existing.status !== 'out_for_review' && actor !== 'human') {
    throw httpErr(409, `cannot move to 'done' from '${existing.status}' unless actor=human`);
  }

  const ts = now();
  const fields = ['status = ?', 'updated_at = ?'];
  const values = [status, ts];

  if (status === 'in_progress' && sub_agent_session_key) {
    fields.push('sub_agent_session_key = ?');
    values.push(sub_agent_session_key);
    fields.push('last_heartbeat_at = ?');
    values.push(ts);
  }
  // Clear session key + heartbeat when task leaves in_progress
  if (status !== 'in_progress') {
    fields.push('sub_agent_session_key = ?');
    values.push(null);
    fields.push('last_heartbeat_at = ?');
    values.push(null);
  }
  if (status === 'blocked') {
    fields.push('blocker_notes = ?');
    values.push(blocker_notes || null);
  } else if (existing.status === 'blocked') {
    fields.push('blocker_notes = ?');
    values.push(null);
  }
  if (status === 'done') {
    fields.push('completed_at = ?');
    values.push(ts);
  }

  values.push(id);
  db.prepare(`UPDATE tasks SET ${fields.join(', ')} WHERE id = ?`).run(...values);

  logEvent(id, {
    event_type: 'status_changed',
    actor,
    from_value: existing.status,
    to_value: status,
    note: blocker_notes || note || null,
  });

  return getTask(id);
}

export function pingHeartbeat(id, sub_agent_session_key) {
  const task = getTask(id);
  if (!task) return null;
  if (task.status !== 'in_progress') throw httpErr(409, 'task is not in_progress');
  if (task.sub_agent_session_key && task.sub_agent_session_key !== sub_agent_session_key) {
    throw httpErr(403, 'sub_agent_session_key mismatch');
  }
  db.prepare('UPDATE tasks SET last_heartbeat_at = ? WHERE id = ?').run(now(), id);
  return getTask(id);
}

export function addComment(id, { actor = 'human', note }) {
  if (!note || !note.trim()) throw httpErr(400, 'note required');
  const task = getTask(id);
  if (!task) return null;
  logEvent(id, { event_type: 'comment', actor, note: note.trim() });
  db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(now(), id);
  return getTaskDetail(id);
}

// ---- Blockers ---------------------------------------------------------------
export function addBlocker(blocked_id, blocker_id, { actor = 'human' } = {}) {
  if (blocked_id === blocker_id) throw httpErr(400, 'task cannot block itself');
  const a = getTask(blocked_id);
  const b = getTask(blocker_id);
  if (!a || !b) throw httpErr(404, 'task not found');
  try {
    db.prepare('INSERT INTO task_blocks (blocked_task_id, blocker_task_id, created_at) VALUES (?, ?, ?)')
      .run(blocked_id, blocker_id, now());
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return getTaskDetail(blocked_id);
    throw e;
  }
  logEvent(blocked_id, { event_type: 'blocked_added', actor, to_value: String(blocker_id) });
  return getTaskDetail(blocked_id);
}

export function removeBlocker(blocked_id, blocker_id, { actor = 'human' } = {}) {
  const info = db.prepare('DELETE FROM task_blocks WHERE blocked_task_id = ? AND blocker_task_id = ?')
    .run(blocked_id, blocker_id);
  if (info.changes) {
    logEvent(blocked_id, { event_type: 'blocked_removed', actor, from_value: String(blocker_id) });
  }
  return getTaskDetail(blocked_id);
}

// ---- Events -----------------------------------------------------------------
export function logEvent(task_id, { event_type, from_value = null, to_value = null, actor, note = null }) {
  db.prepare(`
    INSERT INTO task_events (task_id, event_type, from_value, to_value, actor, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(task_id, event_type, from_value, to_value, actor || 'system', note, now());
}

export function recentEvents(limit = 30) {
  return db.prepare(`
    SELECT te.*, t.title as task_title, t.project_id as project_id
    FROM task_events te
    JOIN tasks t ON t.id = te.task_id
    ORDER BY te.created_at DESC
    LIMIT ?
  `).all(limit);
}

// ---- Dashboard summary ------------------------------------------------------
export function dashboardSummary() {
  const statusRows = db.prepare('SELECT status, COUNT(*) as count FROM tasks GROUP BY status').all();
  const statusCounts = Object.fromEntries(VALID_STATUSES.map(s => [s, 0]));
  for (const r of statusRows) statusCounts[r.status] = r.count;

  const projectCount = db.prepare("SELECT COUNT(*) as c FROM projects WHERE status = 'active'").get().c;

  const reviewQueue = db.prepare(`
    SELECT * FROM tasks WHERE status = 'out_for_review' ORDER BY updated_at DESC LIMIT 25
  `).all();

  const blocked = db.prepare(`
    SELECT * FROM tasks WHERE status = 'blocked' ORDER BY updated_at DESC LIMIT 25
  `).all();

  return {
    status_counts: statusCounts,
    active_projects: projectCount,
    review_queue: reviewQueue,
    blocked,
    recent_events: recentEvents(20),
  };
}

// ---- Health Checks ----------------------------------------------------------
export function getHealthCheck(projectId) {
  return db.prepare('SELECT * FROM health_checks WHERE project_id = ?').get(projectId);
}

export function upsertHealthCheck(projectId, url) {
  const existing = getHealthCheck(projectId);
  if (existing) {
    db.prepare('UPDATE health_checks SET url = ? WHERE project_id = ?').run(url, projectId);
  } else {
    db.prepare('INSERT INTO health_checks (project_id, url, created_at) VALUES (?, ?, ?)').run(projectId, url, now());
  }
  return getHealthCheck(projectId);
}

export function recordHealthCheckResult(projectId, { status, responseTimeMs, error = null }) {
  const ts = now();
  const existing = getHealthCheck(projectId);
  if (!existing) return null;
  
  // Record in history table
  db.prepare(`
    INSERT INTO health_check_history (project_id, status, response_time_ms, error, checked_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(projectId, status, responseTimeMs, error, ts);
  
  // Clean up old history (keep last 7 days)
  db.prepare(`
    DELETE FROM health_check_history 
    WHERE project_id = ? AND checked_at < ?
  `).run(projectId, ts - 7 * 86400000);
  
  // Calculate 24h error count from history
  const errorCount24h = db.prepare(`
    SELECT COUNT(*) as c FROM health_check_history 
    WHERE project_id = ? AND checked_at > ? AND status = 'unhealthy'
  `).get(projectId, ts - 86400000).c;
  
  const updates = {
    status,
    response_time_ms: responseTimeMs,
    last_check_at: ts,
    error_count_24h: errorCount24h,
    last_error: error
  };
  
  if (status === 'healthy' || status === 'degraded') {
    updates.last_success_at = ts;
  }
  
  const fields = Object.keys(updates).map(k => `${k} = ?`).join(', ');
  const values = Object.values(updates);
  values.push(projectId);
  
  db.prepare(`UPDATE health_checks SET ${fields} WHERE project_id = ?`).run(...values);
  return getHealthCheck(projectId);
}

export function listHealthChecks() {
  return db.prepare(`
    SELECT hc.*, p.name as project_name, p.slug as project_slug
    FROM health_checks hc
    JOIN projects p ON p.id = hc.project_id
    WHERE p.status = 'active'
    ORDER BY hc.last_check_at DESC
  `).all();
}

export function deleteHealthCheck(projectId) {
  db.prepare('DELETE FROM health_check_history WHERE project_id = ?').run(projectId);
  return db.prepare('DELETE FROM health_checks WHERE project_id = ?').run(projectId);
}

export function getHealthCheckHistory(projectId, hours = 24) {
  const since = now() - (hours * 3600000);
  return db.prepare(`
    SELECT * FROM health_check_history 
    WHERE project_id = ? AND checked_at > ?
    ORDER BY checked_at ASC
  `).all(projectId, since);
}

// ---- Error helper -----------------------------------------------------------
export function httpErr(status, message) {
  const err = new Error(message);
  err.httpStatus = status;
  return err;
}
