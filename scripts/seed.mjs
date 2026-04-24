// One-shot seed script. Safe to re-run: skips projects whose slug already exists.
const BASE = process.env.TASKDECK_URL || 'http://localhost:3117';

async function req(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}: ${text}`);
  return data;
}

async function upsertProject(def) {
  const existing = await req('GET', '/api/projects');
  const found = existing.find(p => p.name === def.name);
  if (found) {
    console.log(`  project "${def.name}" already exists as id=${found.id}, skipping create`);
    return found;
  }
  const p = await req('POST', '/api/projects', def);
  console.log(`  created project "${p.name}" (id=${p.id})`);
  return p;
}

async function ensureTask(project_id, def) {
  const list = await req('GET', `/api/tasks?project_id=${project_id}`);
  const found = list.find(t => t.title === def.title);
  if (found) { console.log(`    task "${def.title}" exists (id=${found.id})`); return found; }
  const t = await req('POST', '/api/tasks', { project_id, ...def });
  console.log(`    created task "${t.title}" (id=${t.id})`);
  return t;
}

const main = async () => {
  console.log('Seeding projects...');

  await upsertProject({
    name: 'noteapp',
    description: 'Simple notetaking prototype with signup/login/CRUD',
    repo_urls: ['https://github.com/puckemerson/noteapp'],
    deployment_urls: ['https://noteapp.puckemerson.workers.dev'],
  });

  await upsertProject({
    name: 'FleetManager',
    description: 'AI-driven review site management system',
    repo_urls: ['https://github.com/puckemerson/fleetmanager'],
    deployment_urls: ['https://fleetmanager.puckemerson.workers.dev'],
  });

  const taskdeck = await upsertProject({
    name: 'Taskdeck',
    description: 'Lightweight local task manager for Will and his agents',
    repo_urls: ['https://github.com/puckemerson/taskdeck'],
    deployment_urls: ['http://pascal.tail22fe52.ts.net:3117'],
  });

  console.log('Seeding Taskdeck tasks...');
  await ensureTask(taskdeck.id, { title: 'Add keyboard shortcut reference modal', assigned_to: 'human' });
  await ensureTask(taskdeck.id, { title: 'Wire Finn to auto-claim tasks when spawning sub-agents', assigned_to: 'finn' });
  await ensureTask(taskdeck.id, { title: 'Consider adding due dates' });

  console.log('Seed complete.');
};

main().catch(e => { console.error(e); process.exit(1); });
