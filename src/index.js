// index.js - Hono app + Node server bootstrap
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { serve } from '@hono/node-server';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as db from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const app = new Hono();

// ---- Error wrapper ----------------------------------------------------------
app.onError((err, c) => {
  const status = err.httpStatus || 500;
  if (status >= 500) console.error('[taskdeck] 500:', err);
  return c.json({ error: err.message || 'Internal error' }, status);
});

// ---- Health -----------------------------------------------------------------
app.get('/health', (c) => {
  const checks = {};
  
  // Check database
  try {
    db.db.prepare('SELECT 1').get();
    checks.database = 'ok';
  } catch (e) {
    checks.database = 'error';
  }
  
  const status = Object.values(checks).includes('error') ? 'unhealthy' : 'healthy';
  const statusCode = status === 'unhealthy' ? 503 : 200;
  
  return c.json({
    status,
    service: 'taskdeck',
    version: '1.0.0',
    timestamp: Date.now(),
    uptime: process.uptime(),
    checks
  }, statusCode);
});

// Health check management endpoints
app.get('/api/health-checks', (c) => c.json(db.listHealthChecks()));

app.get('/api/projects/:id/health-history', (c) => {
  const id = Number(c.req.param('id'));
  const hours = Number(c.req.query('hours')) || 24;
  return c.json(db.getHealthCheckHistory(id, hours));
});

app.post('/api/projects/:id/health-check', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const project = db.getProject(id);
  if (!project) return c.json({ error: 'not found' }, 404);
  
  // Update project with health check URL
  db.updateProject(id, { health_check_url: body.url });
  
  // Upsert health check record
  const hc = db.upsertHealthCheck(id, body.url);
  return c.json(hc);
});

app.delete('/api/projects/:id/health-check', (c) => {
  const id = Number(c.req.param('id'));
  db.updateProject(id, { health_check_url: null });
  db.deleteHealthCheck(id);
  return c.json({ ok: true });
});

// ---- Dashboard --------------------------------------------------------------
app.get('/api/dashboard', (c) => c.json(db.dashboardSummary()));

// ---- Projects ---------------------------------------------------------------
app.get('/api/projects', (c) => {
  const status = c.req.query('status');
  return c.json(db.listProjects(status ? { status } : {}));
});

app.get('/api/projects/:id', (c) => {
  const id = Number(c.req.param('id'));
  const project = db.getProjectWithCounts(id);
  if (!project) return c.json({ error: 'not found' }, 404);
  const tasks = db.listTasks({ project_id: id });
  return c.json({ ...project, tasks });
});

app.post('/api/projects', async (c) => {
  const body = await c.req.json();
  const p = db.createProject(body);
  return c.json(p, 201);
});

app.patch('/api/projects/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const p = db.updateProject(id, body);
  if (!p) return c.json({ error: 'not found' }, 404);
  return c.json(p);
});

app.delete('/api/projects/:id', (c) => {
  const id = Number(c.req.param('id'));
  const p = db.archiveProject(id);
  if (!p) return c.json({ error: 'not found' }, 404);
  return c.json(p);
});

// ---- Tasks ------------------------------------------------------------------
app.get('/api/tasks', (c) => {
  const project_id = c.req.query('project_id');
  const status = c.req.query('status');
  const assigned_to = c.req.query('assigned_to');
  const filter = {};
  if (project_id !== undefined) filter.project_id = Number(project_id);
  if (status) filter.status = status;
  if (assigned_to) filter.assigned_to = assigned_to;
  return c.json(db.listTasks(filter));
});

app.get('/api/tasks/:id', (c) => {
  const id = Number(c.req.param('id'));
  const t = db.getTaskDetail(id);
  if (!t) return c.json({ error: 'not found' }, 404);
  return c.json(t);
});

app.post('/api/tasks', async (c) => {
  const body = await c.req.json();
  const t = db.createTask(body);
  return c.json(t, 201);
});

app.patch('/api/tasks/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const actor = body.actor || 'human';
  const t = db.updateTask(id, body, { actor });
  if (!t) return c.json({ error: 'not found' }, 404);
  return c.json(t);
});

app.post('/api/tasks/:id/status', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const t = db.updateTaskStatus(id, body.status, {
    actor: body.actor || 'human',
    sub_agent_session_key: body.sub_agent_session_key || null,
    blocker_notes: body.blocker_notes || null,
    note: body.note || null,
  });
  if (!t) return c.json({ error: 'not found' }, 404);
  return c.json(t);
});

app.post('/api/tasks/:id/comments', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const t = db.addComment(id, { actor: body.actor || 'human', note: body.note });
  if (!t) return c.json({ error: 'not found' }, 404);
  return c.json(t);
});

app.post('/api/tasks/:id/blockers', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const blocker_id = Number(body.blocker_task_id);
  const t = db.addBlocker(id, blocker_id, { actor: body.actor || 'human' });
  return c.json(t);
});

app.delete('/api/tasks/:id/blockers/:blocker_task_id', (c) => {
  const id = Number(c.req.param('id'));
  const blocker_id = Number(c.req.param('blocker_task_id'));
  const t = db.removeBlocker(id, blocker_id);
  return c.json(t);
});

// ---- Agent endpoints --------------------------------------------------------
app.post('/api/agent/claim', async (c) => {
  const body = await c.req.json();
  const id = Number(body.task_id);
  const key = body.sub_agent_session_key;
  if (!key) return c.json({ error: 'sub_agent_session_key required' }, 400);
  const task = db.getTask(id);
  if (!task) return c.json({ error: 'task not found' }, 404);
  if (task.status !== 'not_started') {
    return c.json({ error: `task is ${task.status}, cannot claim`, task }, 409);
  }
  const depCheck = db.getTaskDependencyStatus(id);
  if (!depCheck.ok) {
    return c.json({
      error: `dependency not satisfied: ${depCheck.reason}`,
      task,
      dependency: depCheck.dependency || null,
    }, 409);
  }
  const actor = body.actor || `agent:${key.slice(0, 8)}`;
  const t = db.updateTaskStatus(id, 'in_progress', {
    actor,
    sub_agent_session_key: key,
    note: body.note || 'claimed by agent',
  });
  return c.json(t);
});

app.post('/api/agent/complete', async (c) => {
  const body = await c.req.json();
  const id = Number(body.task_id);
  const key = body.sub_agent_session_key;
  if (!key) return c.json({ error: 'sub_agent_session_key required' }, 400);
  const task = db.getTask(id);
  if (!task) return c.json({ error: 'task not found' }, 404);
  if (task.sub_agent_session_key && task.sub_agent_session_key !== key) {
    return c.json({ error: 'sub_agent_session_key mismatch' }, 403);
  }
  const actor = body.actor || `agent:${key.slice(0, 8)}`;
  const t = db.updateTaskStatus(id, 'out_for_review', {
    actor,
    sub_agent_session_key: key,
    note: body.note || null,
    requireSessionKey: true,
  });
  return c.json(t);
});

app.post('/api/tasks/:id/heartbeat', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const key = body.sub_agent_session_key;
  if (!key) return c.json({ error: 'sub_agent_session_key required' }, 400);
  const t = db.pingHeartbeat(id, key);
  if (!t) return c.json({ error: 'task not found' }, 404);
  return c.json({ ok: true, last_heartbeat_at: t.last_heartbeat_at });
});

app.post('/api/agent/fail', async (c) => {
  const body = await c.req.json();
  const id = Number(body.task_id);
  const key = body.sub_agent_session_key;
  if (!key) return c.json({ error: 'sub_agent_session_key required' }, 400);
  const task = db.getTask(id);
  if (!task) return c.json({ error: 'task not found' }, 404);
  if (task.sub_agent_session_key && task.sub_agent_session_key !== key) {
    return c.json({ error: 'sub_agent_session_key mismatch' }, 403);
  }
  const actor = body.actor || `agent:${key.slice(0, 8)}`;
  const t = db.updateTaskStatus(id, 'blocked', {
    actor,
    sub_agent_session_key: key,
    blocker_notes: body.blocker_notes || 'agent reported failure',
    requireSessionKey: true,
  });
  return c.json(t);
});

// ---- Agent activity --------------------------------------------------------
app.get('/api/agents', async (c) => {
  const { readFile } = await import('node:fs/promises');
  const SESSIONS_PATH = '/home/wlifferth/.openclaw/agents/main/sessions/sessions.json';
  try {
    const raw = await readFile(SESSIONS_PATH, 'utf-8');
    const store = JSON.parse(raw);

    const main = store['agent:main:main'] || {};

    // Channel sessions: keys matching agent:main:<provider>:*
    const channelSessions = Object.entries(store)
      .filter(([k]) => /^agent:main:[^s][^:]+:/.test(k) && !k.includes(':subagent:'))
      .map(([k, v]) => ({ sessionKey: k, ...v }));

    // Subagent sessions: keys matching agent:main:subagent:*
    const subagentSessions = Object.entries(store)
      .filter(([k]) => k.startsWith('agent:main:subagent:'))
      .map(([k, v]) => ({ sessionKey: k, ...v }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    return c.json({ main, channelSessions, subagentSessions });
  } catch (e) {
    return c.json({ error: String(e.message), main: {}, channelSessions: [], subagentSessions: [] }, 500);
  }
});

// ---- Static frontend --------------------------------------------------------
app.use('/*', serveStatic({ root: path.relative(process.cwd(), PUBLIC_DIR) || './public' }));
app.get('/', serveStatic({ path: path.join(path.relative(process.cwd(), PUBLIC_DIR) || './public', 'index.html') }));

// ---- Start ------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3117);
const HOST = process.env.HOST || '0.0.0.0';

serve({ fetch: app.fetch, port: PORT, hostname: HOST }, (info) => {
  console.log(`[taskdeck] listening on http://${info.address}:${info.port}`);
});
