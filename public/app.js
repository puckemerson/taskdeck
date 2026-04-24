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
    } else if (route.startsWith('/tasks/')) {
      const id = Number(route.split('/')[2]);
      await renderTasksForStatus(route);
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

  const grid = el('div', { class: 'stat-grid' });
  grid.appendChild(el('div', { class: 'stat-card' }, [
    el('div', { class: 'num' }, String(data.active_projects)),
    el('div', { class: 'lbl' }, 'Active projects'),
  ]));
  for (const s of STATUSES) {
    grid.appendChild(el('div', { class: 'stat-card' }, [
      el('div', { class: 'num' }, String(data.status_counts[s] || 0)),
      el('div', { class: 'lbl row gap' }, [el('span', { class: `dot ${s}` }), STATUS_LABEL[s]]),
    ]));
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
  li.addEventListener('click', () => openTaskModal(ev.task_id));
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
  const li = el('li', {}, [
    el('span', { class: `dot ${t.status}`, title: STATUS_LABEL[t.status] }),
    el('span', { class: 'title' }, t.title),
    t.assigned_to ? el('span', { class: 'faint' }, `@${t.assigned_to}`) : '',
    el('span', { class: 'faint' }, timeAgo(t.updated_at)),
  ]);
  li.addEventListener('click', () => openTaskModal(t.id));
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
    // fetch counts lazily
    loadProjectCounts(p.id).then(counts => {
      const dots = el('div', { class: 'meta' });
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
  try { const p = await api.getProject(id); return p.task_counts || {}; }
  catch { return {}; }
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

function taskCard(t) {
  const c = el('div', { class: `task-card ${t.status}`, onclick: () => openTaskModal(t.id) }, [
    el('div', { class: 'title' }, t.title),
    el('div', { class: 'sub' }, [
      t.assigned_to ? el('span', {}, '@' + t.assigned_to) : '',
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

// ---- Task modal ----------------------------------------------------------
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
  renderTaskDetail(detail);
}

function renderTaskDetail(t) {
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

  if (t.project_id) {
    meta.appendChild(el('div', {}, [
      el('div', { class: 'muted' }, 'Project'),
      el('a', { href: `#/projects/${t.project_id}` }, '#' + t.project_id),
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
    evUl.appendChild(el('li', {}, [
      el('span', { class: 'actor' }, ev.actor),
      ' ',
      describeEvent(ev) + (ev.event_type === 'comment' ? '' : ''),
      el('span', { class: 'time' }, timeAgo(ev.created_at)),
    ]));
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
