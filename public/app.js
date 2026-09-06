// Taskdeck frontend - vanilla JS SPA
const STATUSES = ['not_started', 'in_progress', 'blocked', 'out_for_review', 'done'];
const STATUS_LABEL = {
  not_started: 'Not started',
  in_progress: 'In progress',
  blocked: 'Blocked',
  out_for_review: 'Review',
  done: 'Done',
};

const view = document.getElementById('view');
const searchInput = document.getElementById('search');
const toast = document.getElementById('toast');

// ---- API ---------------------------------------------------------------
const api = {
  async req(method, url, body) {
    const opts = { method, headers: { 'Content-Type': 'application/json' } };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const r = await fetch(url, opts);
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error((data && data.error) || r.statusText);
    return data;
  },
  get: (u) => api.req('GET', u),
  post: (u, b) => api.req('POST', u, b),
  patch: (u, b) => api.req('PATCH', u, b),
  del: (u) => api.req('DELETE', u),

  dashboard: () => api.get('/api/dashboard'),
  listProjects: () => api.get('/api/projects'),
  getProject: (id) => api.get(`/api/projects/${id}`),
  createProject: (b) => api.post('/api/projects', b),
  updateProject: (id, b) => api.patch(`/api/projects/${id}`, b),
  listTasks: (q) => {
    const qs = q ? '?' + new URLSearchParams(q).toString() : '';
    return api.get('/api/tasks' + qs);
  },
  getTask: (id) => api.get(`/api/tasks/${id}`),
  createTask: (b) => api.post('/api/tasks', b),
  updateTask: (id, b) => api.patch(`/api/tasks/${id}`, b),
  setTaskStatus: (id, b) => api.post(`/api/tasks/${id}/status`, b),
  comment: (id, b) => api.post(`/api/tasks/${id}/comments`, b),
};

// ---- Util ---------------------------------------------------------------
function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    if (c instanceof Node) e.appendChild(c);
    else e.appendChild(document.createTextNode(String(c)));
  }
  return e;
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24); if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30); return `${mo}mo ago`;
}

function renderMarkdown(src) {
  // Ultra-simple markdown: escape HTML, then handle backticks, bold, italics, links, line breaks.
  let s = esc(src || '');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\n/g, '<br/>');
  return s;
}

function showToast(msg, isError = false) {
  toast.textContent = msg;
  toast.classList.toggle('error', isError);
  toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add('hidden'), 3000);
}

// ---- Router ---------------------------------------------------------------
function currentRoute() {
  const h = location.hash.replace(/^#/, '') || '/';
  return h;
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', render);

function setActiveNav() {
  const r = currentRoute();
  document.querySelectorAll('.topbar nav a').forEach(a => {
    const target = a.getAttribute('data-route');
    const active = target === '/' ? r === '/' : r.startsWith(target);
    a.classList.toggle('active', active);
  });
  document.querySelectorAll('.mobile-tabbar a').forEach(a => {
    const target = a.getAttribute('data-mobile-route');
    const active = target === '/' ? r === '/' : r.startsWith(target);
    a.classList.toggle('active', active);
  });
}

async function render() {
  setActiveNav();
  const route = currentRoute();
  view.innerHTML = '';
  try {
    if (route === '/' || route === '') {
      await renderDashboard();
    } else if (route === '/projects') {
      await renderProjectsList();
    } else if (route.startsWith('/projects/')) {
      const id = Number(route.split('/')[2]);
      await renderProjectDetail(id);
    } else if (route.startsWith('/tasks/status/')) {
      const status = route.split('/')[3];
      await renderTasksForStatus(status);
    } else if (route.startsWith('/tasks/')) {
      const id = Number(route.split('/')[2]);
      await renderTaskPage(id);
    } else if (route === '/agents') {
      await renderAgents();
    } else {
      view.appendChild(el('div', { class: 'empty' }, 'Not found'));
    }
  } catch (e) {
    console.error(e);
    view.appendChild(el('div', { class: 'empty' }, 'Error: ' + e.message));
    showToast(e.message, true);
  }
}

// ---- Views ---------------------------------------------------------------
async function renderDashboard() {
  const data = await api.dashboard();

  const h1 = el('h1', {}, 'Dashboard');
  view.appendChild(h1);

  // Active projects — full width at top
  const projectsCard = el('div', { class: 'stat-card stat-card-wide' }, [
    el('div', { class: 'num' }, String(data.active_projects)),
    el('div', { class: 'lbl' }, 'Active projects'),
  ]);
  view.appendChild(projectsCard);

  // Status breakdown cards — clickable, drill into filtered task list
  const grid = el('div', { class: 'stat-grid', style: 'margin-top: 10px;' });
  for (const s of STATUSES) {
    const card = el('div', { class: 'stat-card stat-card-clickable', title: `View ${STATUS_LABEL[s]} tasks` }, [
      el('div', { class: 'num' }, String(data.status_counts[s] || 0)),
      el('div', { class: 'lbl row gap' }, [el('span', { class: `dot ${s}` }), STATUS_LABEL[s]]),
    ]);
    card.addEventListener('click', () => { location.hash = `#/tasks/status/${s}`; });
    grid.appendChild(card);
  }
  view.appendChild(grid);

  const two = el('div', { class: 'grid-2' });

  // Review queue
  const review = el('div', { class: 'panel' }, [el('h3', {}, 'Review queue')]);
  if (!data.review_queue.length) {
    review.appendChild(el('div', { class: 'empty' }, 'Nothing waiting on you.'));
  } else {
    const ul = el('ul', { class: 'task-list' });
    for (const t of data.review_queue) ul.appendChild(taskListItem(t));
    review.appendChild(ul);
  }
  two.appendChild(review);

  // Blocked
  const blocked = el('div', { class: 'panel' }, [el('h3', {}, 'Blocked')]);
  if (!data.blocked.length) {
    blocked.appendChild(el('div', { class: 'empty' }, 'Nothing blocked.'));
  } else {
    const ul = el('ul', { class: 'task-list' });
    for (const t of data.blocked) ul.appendChild(taskListItem(t));
    blocked.appendChild(ul);
  }
  two.appendChild(blocked);

  view.appendChild(two);

  // Recent activity
  const act = el('div', { class: 'panel' }, [el('h3', {}, 'Recent activity')]);
  if (!data.recent_events.length) {
    act.appendChild(el('div', { class: 'empty' }, 'No activity yet.'));
  } else {
    const ul = el('ul', { class: 'activity-feed' });
    for (const ev of data.recent_events) ul.appendChild(activityItem(ev));
    act.appendChild(ul);
  }
  act.style.marginTop = '16px';
  view.appendChild(act);
}

async function renderTasksForStatus(status) {
  const label = STATUS_LABEL[status] || status;
  view.appendChild(el('div', { class: 'breadcrumb' }, [
    el('a', { href: '#/' }, 'Dashboard'),
    ' / ',
    label,
  ]));
  view.appendChild(el('h1', {}, label));

  let tasks;
  try { tasks = await api.listTasks({ status }); }
  catch (e) { view.appendChild(el('div', { class: 'empty' }, 'Error loading tasks: ' + e.message)); return; }

  if (!tasks.length) {
    view.appendChild(el('div', { class: 'empty' }, `No tasks with status "${label}".`));
    return;
  }

  const ul = el('ul', { class: 'task-list' });
  for (const t of tasks) ul.appendChild(taskListItem(t));
  view.appendChild(el('div', { class: 'panel' }, [ul]));
}

function activityItem(ev) {
  const summary = describeEvent(ev);
  const li = el('li', {}, [
    el('div', {}, [
      el('span', { class: 'task-title' }, ev.task_title || `Task #${ev.task_id}`),
      ' ',
      el('span', { class: 'muted' }, summary),
    ]),
    el('div', { class: 'meta' }, `${ev.actor} · ${timeAgo(ev.created_at)}`),
  ]);
  li.style.cursor = 'pointer';
  li.addEventListener('click', () => { location.hash = `#/tasks/${ev.task_id}`; });
  return li;
}

function describeEvent(ev) {
  switch (ev.event_type) {
    case 'created': return 'was created';
    case 'status_changed': return `moved ${ev.from_value || '?'} → ${ev.to_value}`;
    case 'assigned': return `assigned to ${ev.to_value || 'no one'}`;
    case 'comment': return `comment: ${(ev.note || '').slice(0, 80)}`;
    case 'blocked_added': return `blocked by #${ev.to_value}`;
    case 'blocked_removed': return `unblocked from #${ev.from_value}`;
    default: return ev.event_type;
  }
}

function taskListItem(t) {
  const live = isActiveLive(t);
  const li = el('li', {}, [
    el('span', { class: `dot ${t.status}`, title: STATUS_LABEL[t.status] }),
    el('span', { class: 'title' }, t.title),
    live ? el('span', { class: 'live-badge' }, '● live') : '',
    t.assigned_to ? el('span', { class: 'faint' }, `@${t.assigned_to}`) : '',
    el('span', { class: 'faint' }, timeAgo(t.updated_at)),
  ]);
  li.addEventListener('click', () => { location.hash = `#/tasks/${t.id}`; });
  return li;
}

async function renderProjectsList() {
  view.appendChild(el('div', { class: 'row gap', style: 'justify-content: space-between; margin-bottom: 10px;' }, [
    el('h1', {}, 'Projects'),
    el('button', { class: 'btn primary', onclick: openNewProjectPrompt }, '+ New project'),
  ]));
  const projects = await api.listProjects();
  if (!projects.length) {
    view.appendChild(el('div', { class: 'empty' }, 'No projects yet.'));
    return;
  }
  const grid = el('div', { class: 'project-grid' });
  for (const p of projects) {
    const card = el('div', { class: 'project-card', onclick: () => location.hash = `#/projects/${p.id}` }, [
      el('h3', {}, p.name),
      el('div', { class: 'desc' }, p.description || '—'),
    ]);
    // fetch counts and health lazily
    loadProjectCounts(p.id).then(data => {
      const counts = data.task_counts || {};
      const health = data.health_check;
      
      const dots = el('div', { class: 'meta' });
      
      // Health status badge
      if (health && health.last_check_at) {
        const healthBadge = el('span', { 
          class: `health-badge health-${health.status || 'unknown'}`,
          title: health.last_error || `${health.status} - ${health.response_time_ms}ms`
        }, [
          health.status === 'healthy' ? '✓' : health.status === 'degraded' ? '⚠' : '✗',
          ` ${health.response_time_ms}ms`
        ]);
        dots.appendChild(healthBadge);
      }
      
      for (const s of STATUSES) {
        const n = counts[s] || 0;
        if (n === 0) continue;
        dots.appendChild(el('span', { class: 'dot-with-count' }, [
          el('span', { class: `dot ${s}` }),
          String(n),
        ]));
      }
      dots.appendChild(el('span', { class: 'faint' }, timeAgo(p.updated_at)));
      card.appendChild(dots);
    });
    grid.appendChild(card);
  }
  view.appendChild(grid);
}

async function loadProjectCounts(id) {
  try { 
    const p = await api.getProject(id); 
    return { task_counts: p.task_counts || {}, health_check: p.health_check }; 
  }
  catch { return { task_counts: {}, health_check: null }; }
}

async function openNewProjectPrompt() {
  const name = prompt('Project name?');
  if (!name) return;
  const desc = prompt('Description? (optional)') || null;
  try {
    const p = await api.createProject({ name, description: desc });
    showToast(`Created project: ${p.name}`);
    location.hash = `#/projects/${p.id}`;
  } catch (e) { showToast(e.message, true); }
}

async function renderProjectDetail(id) {
  const project = await api.getProject(id);
  if (!project) { view.appendChild(el('div', { class: 'empty' }, 'Project not found')); return; }

  view.appendChild(el('div', { class: 'breadcrumb' }, [
    el('a', { href: '#/projects' }, 'Projects'),
    ' / ',
    project.name,
  ]));

  const header = el('div', { class: 'row gap', style: 'justify-content: space-between; align-items: flex-start; margin-bottom: 6px;' });
  const left = el('div', {});
  const nameEl = el('h1', { class: 'inline-edit', contenteditable: 'true' }, project.name);
  nameEl.addEventListener('blur', async () => {
    const newName = nameEl.textContent.trim();
    if (newName && newName !== project.name) {
      try { await api.updateProject(id, { name: newName }); showToast('Project renamed'); }
      catch (e) { showToast(e.message, true); nameEl.textContent = project.name; }
    }
  });
  left.appendChild(nameEl);

  const descEl = el('div', { class: 'inline-edit muted', contenteditable: 'true', style: 'max-width: 700px;' }, project.description || 'Click to add description…');
  descEl.addEventListener('blur', async () => {
    const newDesc = descEl.textContent.trim();
    if (newDesc !== (project.description || '')) {
      try { await api.updateProject(id, { description: newDesc || null }); showToast('Description saved'); }
      catch (e) { showToast(e.message, true); }
    }
  });
  left.appendChild(descEl);
  header.appendChild(left);

  const right = el('div', { class: 'row gap' }, [
    el('button', { class: 'btn primary', onclick: () => openNewTaskModal(id) }, '+ Task'),
  ]);
  header.appendChild(right);
  view.appendChild(header);

  // Meta chips (repo / deploy URLs)
  if ((project.repo_urls || []).length || (project.deployment_urls || []).length) {
    const meta = el('div', { class: 'row gap', style: 'margin: 8px 0; flex-wrap: wrap;' });
    for (const u of project.repo_urls || []) meta.appendChild(el('a', { href: u, target: '_blank', class: 'chip', rel: 'noopener' }, 'repo: ' + shortUrl(u)));
    for (const u of project.deployment_urls || []) meta.appendChild(el('a', { href: u, target: '_blank', class: 'chip', rel: 'noopener' }, 'deploy: ' + shortUrl(u)));
    view.appendChild(meta);
  }

  // Health check status and history
  if (project.health_check && project.health_check.last_check_at) {
    const hc = project.health_check;
    const healthPanel = el('div', { class: 'panel', style: 'margin-bottom: 16px;' });
    const healthHeader = el('div', { class: 'row gap', style: 'justify-content: space-between; align-items: center; margin-bottom: 12px;' }, [
      el('h3', {}, 'Health Status'),
      el('span', { 
        class: `health-badge health-${hc.status}`,
        style: 'font-size: 14px; padding: 4px 12px;'
      }, [
        hc.status === 'healthy' ? '✓ Healthy' : hc.status === 'degraded' ? '⚠ Degraded' : '✗ Unhealthy'
      ])
    ]);
    healthPanel.appendChild(healthHeader);
    
    const healthMeta = el('div', { class: 'row gap', style: 'flex-wrap: wrap; margin-bottom: 12px;' }, [
      el('span', { class: 'chip' }, `Response: ${hc.response_time_ms}ms`),
      el('span', { class: 'chip' }, `Last check: ${timeAgo(hc.last_check_at)}`),
      hc.error_count_24h > 0 ? el('span', { class: 'chip', style: 'background: #fee; color: #c00;' }, `${hc.error_count_24h} errors (24h)`) : null,
      hc.last_error ? el('span', { class: 'chip', style: 'background: #fee; color: #c00;' }, `Error: ${hc.last_error}`) : null,
    ].filter(Boolean));
    healthPanel.appendChild(healthMeta);
    
    // Load and render health history chart
    const chartContainer = el('div', { style: 'height: 120px; position: relative;' });
    healthPanel.appendChild(chartContainer);
    view.appendChild(healthPanel);
    
    // Fetch history and render chart
    fetch(`/api/projects/${id}/health-history?hours=24`)
      .then(r => r.json())
      .then(history => renderHealthChart(chartContainer, history))
      .catch(e => console.error('Failed to load health history:', e));
  }

  // Kanban
  const tasks = project.tasks || [];
  const kanban = el('div', { class: 'kanban' });
  for (const s of STATUSES) {
    const col = el('div', { class: 'kanban-col' }, [
      el('h3', {}, [
        el('span', { class: `dot ${s}` }),
        STATUS_LABEL[s],
        el('span', { class: 'count' }, String(tasks.filter(t => t.status === s).length)),
      ]),
    ]);
    const colTasks = filterBySearch(tasks.filter(t => t.status === s));
    for (const t of colTasks) {
      col.appendChild(taskCard(t));
    }
    if (!colTasks.length) col.appendChild(el('div', { class: 'faint', style: 'padding: 8px;' }, '—'));
    kanban.appendChild(col);
  }
  view.appendChild(kanban);
}

function shortUrl(u) {
  try { const x = new URL(u); return x.hostname + (x.pathname !== '/' ? x.pathname : ''); }
  catch { return u; }
}

function isActiveLive(t) {
  return t.status === 'in_progress' && t.last_heartbeat_at && (Date.now() - t.last_heartbeat_at) < 60000;
}

function taskCard(t) {
  const live = isActiveLive(t);
  const c = el('div', { class: `task-card ${t.status}${live ? ' live' : ''}`, onclick: () => { location.hash = `#/tasks/${t.id}`; } }, [
    el('div', { class: 'title-row-card' }, [
      el('div', { class: 'title' }, t.title),
      live ? el('span', { class: 'live-badge', title: 'Agent actively working' }, '● live') : '',
    ]),
    el('div', { class: 'sub' }, [
      t.assigned_to ? el('span', {}, '@' + t.assigned_to) : '',
      t.sub_agent_session_key ? el('span', { class: 'agent-key', title: 'Sub-agent session' }, '🤖 ' + t.sub_agent_session_key.slice(0, 8)) : '',
      el('span', {}, timeAgo(t.updated_at)),
    ]),
  ]);
  return c;
}

function filterBySearch(list) {
  const q = (searchInput.value || '').toLowerCase().trim();
  if (!q) return list;
  return list.filter(t => (t.title || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));
}

// ---- Task detail ----------------------------------------------------------
const taskModal = document.getElementById('task-modal');
const taskPanel = document.getElementById('task-modal-panel');
const newTaskModal = document.getElementById('new-task-modal');
const helpModal = document.getElementById('help-modal');

function openModal(modal) { modal.classList.remove('hidden'); }
function closeModal(modal) { modal.classList.add('hidden'); }

document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', (e) => {
  const m = e.target.closest('.modal'); if (m) closeModal(m);
}));

async function openTaskModal(id) {
  taskPanel.innerHTML = '';
  openModal(taskModal);
  let detail;
  try { detail = await api.getTask(id); }
  catch (e) { showToast(e.message, true); closeModal(taskModal); return; }
  await renderTaskDetail(detail);
}

async function renderTaskPage(id) {
  const t = await api.getTask(id);
  view.innerHTML = '';
  view.appendChild(el('div', { class: 'row gap', style: 'margin-bottom:10px;' }, [
    el('button', { class: 'btn', onclick: () => history.back() }, '← Back'),
    el('a', { href: '#/' }, 'Dashboard'),
  ]));
  const projects = await api.listProjects();
  const projectById = new Map((projects || []).map(p => [p.id, p]));
  if (t.project_id) {
    const p = projectById.get(t.project_id);
    view.appendChild(el('div', { class: 'breadcrumb' }, [
      'Project: ',
      el('a', { href: `#/projects/${t.project_id}` }, p?.name || `#${t.project_id}`),
    ]));
  }
  taskPanel.innerHTML = '';
  await renderTaskDetail(t);
  const node = taskPanel.firstElementChild;
  if (node) view.appendChild(node);
}

async function renderTaskDetail(t) {
  taskPanel.innerHTML = '';
  const wrap = el('div', { class: 'task-detail' });

  const titleEl = el('h2', { class: 'inline-edit', contenteditable: 'true' }, t.title);
  titleEl.addEventListener('blur', async () => {
    const nv = titleEl.textContent.trim();
    if (nv && nv !== t.title) {
      try { await api.updateTask(t.id, { title: nv }); showToast('Title saved'); t.title = nv; }
      catch (e) { showToast(e.message, true); titleEl.textContent = t.title; }
    }
  });
  wrap.appendChild(el('div', { class: 'title-row' }, [
    titleEl,
    el('button', { class: 'btn small ghost', onclick: () => closeModal(taskModal), title: 'Close (esc)' }, '✕'),
  ]));

  // Status + assignment row
  const meta = el('div', { class: 'meta-row' });
  const statusSel = el('select', {
    onchange: async (e) => {
      const newStatus = e.target.value;
      try {
        await api.setTaskStatus(t.id, { status: newStatus, actor: 'human' });
        showToast(`Moved to ${STATUS_LABEL[newStatus]}`);
        openTaskModal(t.id); // refresh
      } catch (err) { showToast(err.message, true); e.target.value = t.status; }
    },
  });
  for (const s of STATUSES) {
    const opt = el('option', { value: s }, STATUS_LABEL[s]);
    if (s === t.status) opt.setAttribute('selected', '');
    statusSel.appendChild(opt);
  }
  meta.appendChild(labelWrap('Status', statusSel));

  const assignSel = el('select', {
    onchange: async (e) => {
      try { await api.updateTask(t.id, { assigned_to: e.target.value || null, actor: 'human' }); showToast('Assignee updated'); }
      catch (err) { showToast(err.message, true); }
    },
  });
  for (const opt of [['', '— unassigned —'], ['human', 'human'], ['finn', 'finn']]) {
    const o = el('option', { value: opt[0] }, opt[1]);
    if ((t.assigned_to || '') === opt[0]) o.setAttribute('selected', '');
    assignSel.appendChild(o);
  }
  // Allow custom (agent:xyz) if present
  if (t.assigned_to && !['human', 'finn', ''].includes(t.assigned_to)) {
    const o = el('option', { value: t.assigned_to, selected: '' }, t.assigned_to);
    assignSel.appendChild(o);
  }
  meta.appendChild(labelWrap('Assigned to', assignSel));

  const projects = await api.listProjects();
  const projectSel = el('select', {
    onchange: async (e) => {
      const v = e.target.value;
      try {
        await api.updateTask(t.id, { project_id: v ? Number(v) : null, actor: 'human' });
        showToast('Project updated');
        if (location.hash.startsWith('#/tasks/')) {
          await renderTaskPage(t.id);
        } else {
          openTaskModal(t.id);
        }
      } catch (err) { showToast(err.message, true); }
    },
  });
  projectSel.appendChild(el('option', { value: '' }, '— none —'));
  for (const p of projects || []) {
    const o = el('option', { value: String(p.id) }, p.name);
    if (t.project_id === p.id) o.setAttribute('selected', '');
    projectSel.appendChild(o);
  }
  meta.appendChild(labelWrap('Project', projectSel));

  if (t.project_id) {
    const p = (projects || []).find(x => x.id === t.project_id);
    meta.appendChild(el('div', {}, [
      el('div', { class: 'muted' }, 'Project page'),
      el('a', { href: `#/projects/${t.project_id}` }, p?.name || ('#' + t.project_id)),
    ]));
  }
  if (t.sub_agent_session_key) {
    meta.appendChild(el('div', {}, [
      el('div', { class: 'muted' }, 'Session key'),
      el('code', { class: 'faint' }, t.sub_agent_session_key.slice(0, 12) + '…'),
    ]));
  }
  wrap.appendChild(meta);

  // Description
  const descEl = el('div', { class: 'description inline-edit', contenteditable: 'true' });
  descEl.innerHTML = renderMarkdown(t.description || '');
  descEl.addEventListener('focus', () => { descEl.textContent = t.description || ''; });
  descEl.addEventListener('blur', async () => {
    const nv = descEl.textContent;
    if (nv !== (t.description || '')) {
      try { await api.updateTask(t.id, { description: nv || null }); showToast('Description saved'); t.description = nv; }
      catch (err) { showToast(err.message, true); }
    }
    descEl.innerHTML = renderMarkdown(t.description || '');
  });
  wrap.appendChild(el('h3', {}, 'Description'));
  wrap.appendChild(descEl);

  // Blocker notes if blocked
  if (t.status === 'blocked' && t.blocker_notes) {
    wrap.appendChild(el('h3', {}, 'Blocked because'));
    wrap.appendChild(el('div', { class: 'description' }, t.blocker_notes));
  }

  // Blockers
  if ((t.blockers || []).length) {
    wrap.appendChild(el('h3', {}, 'Blocked by'));
    const ul = el('ul', { class: 'task-list' });
    for (const b of t.blockers) {
      const li = taskListItem(b);
      li.appendChild(el('button', { class: 'btn small ghost', onclick: async (e) => {
        e.stopPropagation();
        try { await api.del(`/api/tasks/${t.id}/blockers/${b.id}`); openTaskModal(t.id); }
        catch (err) { showToast(err.message, true); }
      } }, '✕'));
      ul.appendChild(li);
    }
    wrap.appendChild(ul);
  }

  // Events
  wrap.appendChild(el('h3', {}, 'History'));
  const evUl = el('ul', { class: 'events' });
  const events = [...(t.events || [])].reverse();
  for (const ev of events) {
    const summary = el('div', {}, [
      el('span', { class: 'actor' }, ev.actor),
      ' ',
      describeEvent(ev),
      el('span', { class: 'time' }, timeAgo(ev.created_at)),
    ]);

    const noteText = (ev.note || '').trim();
    const noteBlock = noteText
      ? el('div', { class: 'event-note description', style: 'margin-top:4px;' }, [
          el('div', { html: renderMarkdown(noteText) }),
        ])
      : null;

    evUl.appendChild(el('li', {}, [summary, noteBlock]));
  }
  if (!events.length) evUl.appendChild(el('li', {}, 'No history yet.'));
  wrap.appendChild(evUl);

  // Comment box
  const commentInput = el('textarea', { rows: 2, placeholder: 'Add a comment…' });
  const commentBtn = el('button', { class: 'btn primary', onclick: async () => {
    const note = commentInput.value.trim(); if (!note) return;
    try {
      await api.comment(t.id, { actor: 'human', note });
      commentInput.value = '';
      openTaskModal(t.id);
    } catch (err) { showToast(err.message, true); }
  } }, 'Comment');
  wrap.appendChild(el('div', { class: 'row gap', style: 'margin-top: 8px; align-items: flex-end;' }, [
    el('div', { style: 'flex: 1;' }, commentInput),
    commentBtn,
  ]));

  taskPanel.appendChild(wrap);
}

function labelWrap(lbl, node) {
  const d = el('div', {});
  d.appendChild(el('div', { class: 'muted' }, lbl));
  d.appendChild(node);
  return d;
}

// ---- New task modal ------------------------------------------------------
document.getElementById('new-task-btn').addEventListener('click', () => openNewTaskModal());
document.getElementById('mobile-new-task-btn').addEventListener('click', () => openNewTaskModal());

async function openNewTaskModal(forcedProjectId = null) {
  const form = document.getElementById('new-task-form');
  const projSel = form.project_id;
  projSel.innerHTML = '<option value="">— none —</option>';
  try {
    const projects = await api.listProjects();
    for (const p of projects) {
      const o = el('option', { value: String(p.id) }, p.name);
      if (forcedProjectId && p.id === forcedProjectId) o.setAttribute('selected', '');
      projSel.appendChild(o);
    }
  } catch {}
  form.title.value = '';
  form.description.value = '';
  form.assigned_to.value = '';
  openModal(newTaskModal);
  setTimeout(() => form.title.focus(), 50);
}

document.getElementById('new-task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const body = {
    title: form.title.value.trim(),
    project_id: form.project_id.value ? Number(form.project_id.value) : null,
    assigned_to: form.assigned_to.value || null,
    description: form.description.value.trim() || null,
  };
  if (!body.title) return;
  try {
    const t = await api.createTask(body);
    showToast('Task created');
    closeModal(newTaskModal);
    render();
    setTimeout(() => openTaskModal(t.id), 100);
  } catch (err) { showToast(err.message, true); }
});

// ---- Agent monitoring view -----------------------------------------------
let agentsRefreshInterval = null;
let agentsLastData = null; // cache last successful fetch

function clearAgentsInterval() {
  if (agentsRefreshInterval) {
    clearInterval(agentsRefreshInterval);
    agentsRefreshInterval = null;
  }
}

window.addEventListener('hashchange', () => {
  if (currentRoute() !== '/agents') clearAgentsInterval();
});

async function renderAgents() {
  clearAgentsInterval();
  view.innerHTML = '';

  // Header row with refresh indicator
  const refreshBadge = el('span', { class: 'refresh-badge hidden' }, '↻');
  const showOlderState = { open: false };

  const header = el('div', { class: 'agents-header' }, [
    el('h1', {}, 'Agent activity'),
    refreshBadge,
  ]);
  view.appendChild(header);

  // Agent section container — rendered into, not replaced
  const agentSection = el('div', { class: 'agent-section' });
  agentSection.appendChild(el('div', { class: 'empty' }, 'Loading agent activity…'));
  view.appendChild(agentSection);

  async function fetchAndRender(isRefresh) {
    refreshBadge.classList.remove('hidden');

    let data;
    try {
      data = await api.get('/api/agents');
      agentsLastData = data;
    } catch (e) {
      refreshBadge.classList.add('hidden');
      // On error, only show error if we have no prior data
      if (!agentsLastData) {
        agentSection.innerHTML = '';
        agentSection.appendChild(el('div', { class: 'empty' }, 'Error loading agents: ' + e.message));
      }
      return;
    }

    refreshBadge.classList.add('hidden');
    renderAgentSection(agentSection, data, showOlderState);
  }

  await fetchAndRender(false);

  agentsRefreshInterval = setInterval(() => {
    if (currentRoute() === '/agents') fetchAndRender(true);
    else clearAgentsInterval();
  }, 5000);
}

function renderAgentSection(container, data, showOlderState) {
  const { main = {}, channelSessions = [], subagentSessions = [] } = data;
  const isActive = main.status === 'running' || subagentSessions.some(s => s.status === 'running');

  container.innerHTML = '';
  const agentBlock = el('div', { class: 'agent-block' });

  // Agent header
  const agentStatus = isActive ? 'running' : 'idle';
  agentBlock.appendChild(el('div', { class: 'agent-block-header' }, [
    el('span', { class: 'agent-name' }, '🐶 Finn'),
    el('span', { class: `agent-status-badge ${agentStatus}` }, agentStatus === 'running' ? '● active' : '● idle'),
    main.model ? el('span', { class: 'agent-model' }, main.model) : '',
  ]));

  // Real channel sessions — nested under Finn
  for (const cs of channelSessions) {
    const provider = cs.origin?.provider || cs.sessionKey.split(':')[2] || 'channel';
    const label = cs.origin?.label || provider;
    const icon = provider === 'telegram' ? '📱' : provider === 'discord' ? '💬' : '🔗';
    agentBlock.appendChild(el('div', { class: 'session-row' }, [
      el('span', { class: 'session-icon' }, icon),
      el('span', { class: 'session-name' }, label),
      el('span', { class: 'session-meta' }, cs.updatedAt ? timeAgo(cs.updatedAt) : 'connected'),
    ]));
  }

  // Subagent rows — split active vs done
  const active = subagentSessions.filter(s => s.status === 'running');
  const failed = subagentSessions.filter(s => s.status === 'error');
  const recent = subagentSessions.filter(s => s.status === 'done' || !s.status).slice(0, 5);
  const older = subagentSessions.filter(s => s.status === 'done' || !s.status).slice(5);

  for (const s of [...active, ...failed, ...recent]) {
    agentBlock.appendChild(subagentRow(s));
  }

  if (older.length > 0) {
    const toggleBtn = el('button', {
      class: 'btn ghost show-older-btn',
      onclick: () => {
        showOlderState.open = !showOlderState.open;
        olderList.classList.toggle('hidden', !showOlderState.open);
        toggleBtn.textContent = showOlderState.open ? `Hide older ▲` : `Show ${older.length} older ▼`;
      }
    }, showOlderState.open ? `Hide older ▲` : `Show ${older.length} older ▼`);
    agentBlock.appendChild(toggleBtn);
    const olderList = el('div', { class: showOlderState.open ? '' : 'hidden' });
    for (const s of older) olderList.appendChild(subagentRow(s));
    agentBlock.appendChild(olderList);
  }

  container.appendChild(agentBlock);
}

function subagentRow(s) {
  const shortKey = s.sessionKey ? s.sessionKey.slice(-8) : '?';
  const label = s.label || shortKey;
  const ts = s.endedAt || s.updatedAt || 0;
  const timeStr = ts ? timeAgo(ts) : '';
  const status = s.status || 'done';

  return el('div', { class: `session-row subagent-row status-${status}` }, [
    el('span', { class: 'session-icon' }, '🤖'),
    el('span', { class: `subagent-status-dot ${status}` }),
    el('span', { class: 'session-name mono' }, label),
    el('span', { class: 'session-meta' }, [
      el('span', { class: `status-chip ${status}` }, status),
      s.model ? el('span', { class: 'faint' }, ' · ' + s.model.replace('claude-', '')) : '',
      timeStr ? el('span', {}, ' · ' + timeStr) : '',
    ]),
  ]);
}

// ---- Search filter -------------------------------------------------------
let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => render(), 120);
});

// ---- Shortcuts -----------------------------------------------------------
let gPressed = false;
document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;

  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.hidden)').forEach(m => closeModal(m));
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    return;
  }

  if (typing) return;

  if (e.key === '/') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
    return;
  }
  if (e.key === 'n') { e.preventDefault(); openNewTaskModal(); return; }
  if (e.key === '?') { e.preventDefault(); openModal(helpModal); return; }

  if (e.key === 'g') { gPressed = true; setTimeout(() => gPressed = false, 1000); return; }
  if (gPressed && e.key === 'd') { location.hash = '#/'; gPressed = false; return; }
  if (gPressed && e.key === 'p') { location.hash = '#/projects'; gPressed = false; return; }
});

// ---- Health Chart Renderer --------------------------------------------------
function renderHealthChart(container, history) {
  if (!history || history.length === 0) {
    container.innerHTML = '<div style="color: #999; text-align: center; padding: 40px;">No health check data available</div>';
    return;
  }
  
  const width = container.offsetWidth;
  const height = 120;
  const padding = { top: 10, right: 10, bottom: 20, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  
  // Find min/max response times
  const responseTimes = history.map(h => h.response_time_ms || 0);
  const maxTime = Math.max(...responseTimes, 100);
  const minTime = Math.min(...responseTimes);
  
  // Create SVG
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.style.display = 'block';
  
  // Background
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', width);
  bg.setAttribute('height', height);
  bg.setAttribute('fill', '#fafafa');
  svg.appendChild(bg);
  
  // Grid lines
  const gridLines = [0.25, 0.5, 0.75, 1.0];
  gridLines.forEach(ratio => {
    const y = padding.top + chartHeight * (1 - ratio);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', padding.left);
    line.setAttribute('y1', y);
    line.setAttribute('x2', padding.left + chartWidth);
    line.setAttribute('y2', y);
    line.setAttribute('stroke', '#e0e0e0');
    line.setAttribute('stroke-width', '1');
    svg.appendChild(line);
    
    // Y-axis label
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', padding.left - 5);
    label.setAttribute('y', y + 4);
    label.setAttribute('text-anchor', 'end');
    label.setAttribute('font-size', '10');
    label.setAttribute('fill', '#999');
    label.textContent = Math.round(maxTime * ratio) + 'ms';
    svg.appendChild(label);
  });
  
  // Plot points and lines
  const points = [];
  history.forEach((h, i) => {
    const x = padding.left + (i / (history.length - 1 || 1)) * chartWidth;
    const ratio = (h.response_time_ms || 0) / maxTime;
    const y = padding.top + chartHeight * (1 - ratio);
    points.push({ x, y, status: h.status, time: h.response_time_ms, checked_at: h.checked_at });
  });
  
  // Draw line
  if (points.length > 1) {
    const pathData = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathData);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', '#4a90e2');
    path.setAttribute('stroke-width', '2');
    svg.appendChild(path);
  }
  
  // Draw points
  points.forEach(p => {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', p.x);
    circle.setAttribute('cy', p.y);
    circle.setAttribute('r', '4');
    circle.setAttribute('fill', p.status === 'healthy' ? '#4caf50' : p.status === 'degraded' ? '#ff9800' : '#f44336');
    circle.setAttribute('stroke', '#fff');
    circle.setAttribute('stroke-width', '2');
    
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = `${p.time}ms - ${p.status} - ${new Date(p.checked_at).toLocaleString()}`;
    circle.appendChild(title);
    
    svg.appendChild(circle);
  });
  
  // Time axis labels (first and last)
  if (history.length > 0) {
    const firstTime = new Date(history[0].checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const lastTime = new Date(history[history.length - 1].checked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    const firstLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    firstLabel.setAttribute('x', padding.left);
    firstLabel.setAttribute('y', height - 5);
    firstLabel.setAttribute('font-size', '10');
    firstLabel.setAttribute('fill', '#999');
    firstLabel.textContent = firstTime;
    svg.appendChild(firstLabel);
    
    const lastLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    lastLabel.setAttribute('x', padding.left + chartWidth);
    lastLabel.setAttribute('y', height - 5);
    lastLabel.setAttribute('text-anchor', 'end');
    lastLabel.setAttribute('font-size', '10');
    lastLabel.setAttribute('fill', '#999');
    lastLabel.textContent = lastTime;
    svg.appendChild(lastLabel);
  }
  
  container.appendChild(svg);
}
