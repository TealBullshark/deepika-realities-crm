import {
  api,
  esc,
  formatDateTime,
  channelBadge,
  tierBadge,
  buildWaLink,
} from '../api.js';
import { openNewReminderModal, showToast } from '../components/modals.js';

let showCompleted = false;

export function renderReminders(container, app) {
  const leadMap = Object.fromEntries(app.state.leads.map((l) => [l.id, l]));
  const now = Date.now();
  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);
  const endTomorrow = new Date(endToday.getTime() + 86400 * 1000);

  const overdue = [];
  const today = [];
  const tomorrow = [];
  const upcoming = [];
  const completed = [];

  for (const r of [...app.state.reminders].sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt))) {
    if (r.completed) {
      completed.push(r);
      continue;
    }
    const t = new Date(r.dueAt).getTime();
    if (t < now) overdue.push(r);
    else if (t <= endToday.getTime()) today.push(r);
    else if (t <= endTomorrow.getTime()) tomorrow.push(r);
    else upcoming.push(r);
  }

  const notifStatus =
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

  const groupHtml = (title, items, accentCls = '') => {
    if (items.length === 0) return '';
    return `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <h3 class="card-title ${accentCls}">${esc(title)}</h3>
            <span class="badge ${accentCls === 'rem-due-overdue' ? 'badge-hot' : 'badge-pending'} mono">${items.length}</span>
          </div>
        </div>
        <div class="reminder-list">
          ${items
            .map((r) => {
              const lead = leadMap[r.leadId];
              return `
                <div class="reminder-row">
                  <button class="rem-check ${r.completed ? 'done' : ''}" data-rem-toggle="${esc(r.id)}" data-rem-done="${r.completed ? '0' : '1'}" title="${r.completed ? 'Reopen' : 'Mark complete'}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
                  </button>
                  <div class="rem-body">
                    <div class="rem-title ${r.completed ? 'done' : ''}">${esc(r.title)}</div>
                    <div class="rem-meta">
                      <span class="${!r.completed && accentCls ? accentCls : ''}">${esc(formatDateTime(r.dueAt))}</span>
                      <span class="tag-chip" style="text-transform:capitalize;">${esc(r.type.replace('_', ' '))}</span>
                      ${r.priority === 'high' ? `<span class="badge badge-hot">High</span>` : ''}
                      ${
                        lead
                          ? `<button class="btn btn-ghost btn-xs" style="height:20px;padding:0 6px;border:none;color:var(--primary);" data-open-lead="${esc(lead.id)}">${esc(lead.name)}</button>`
                          : ''
                      }
                      ${lead ? channelBadge(lead.source) : ''}
                      ${lead ? tierBadge(lead.tier) : ''}
                    </div>
                    ${r.note ? `<div class="muted" style="font-size:12px;margin-top:4px;">${esc(r.note)}</div>` : ''}
                  </div>
                  <div class="rem-actions">
                    ${
                      lead?.phone && !r.completed
                        ? `<a class="btn btn-secondary btn-xs" href="${esc(buildWaLink(lead.phone))}" target="_blank" rel="noopener">WA</a>`
                        : ''
                    }
                    ${
                      !r.completed
                        ? `<button class="btn btn-ghost btn-xs" data-snooze="${esc(r.id)}:2">+2h</button>
                           <button class="btn btn-ghost btn-xs" data-snooze="${esc(r.id)}:24">+1d</button>`
                        : ''
                    }
                    <a class="btn btn-ghost btn-xs" href="/api/reminders/export/ics?id=${encodeURIComponent(r.id)}" title="Download calendar invite">.ics</a>
                    <button class="btn btn-ghost btn-xs" data-rem-del="${esc(r.id)}" title="Delete">×</button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  };

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <button class="btn btn-primary btn-sm" id="rem-new-btn">+ New Reminder</button>
        <button class="btn btn-secondary btn-sm" id="rem-toggle-done">${showCompleted ? 'Hide' : 'Show'} Completed (${completed.length})</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${
          notifStatus === 'default'
            ? `<button class="btn btn-ghost btn-sm" id="rem-enable-notif">Enable Browser Alerts</button>`
            : notifStatus === 'granted'
              ? `<span class="badge badge-success">Browser alerts active</span>`
              : ''
        }
        <a class="btn btn-secondary btn-sm" href="/api/reminders/export/ics" download>Export All (.ics)</a>
      </div>
    </div>

    ${groupHtml('Overdue', overdue, 'rem-due-overdue')}
    ${groupHtml('Due Today', today, 'rem-due-today')}
    ${groupHtml('Tomorrow', tomorrow)}
    ${groupHtml('Upcoming', upcoming)}
    ${
      !overdue.length && !today.length && !tomorrow.length && !upcoming.length
        ? `<div class="card empty-state">Zero pending reminders! Schedule your next site visit or follow-up above.</div>`
        : ''
    }
    ${showCompleted ? groupHtml('Completed', completed) : ''}
  `;

  container.querySelector('#rem-new-btn').addEventListener('click', () => openNewReminderModal(app));
  container.querySelector('#rem-toggle-done').addEventListener('click', () => {
    showCompleted = !showCompleted;
    renderReminders(container, app);
  });

  container.querySelector('#rem-enable-notif')?.addEventListener('click', async () => {
    const res = await Notification.requestPermission();
    if (res === 'granted') {
      showToast('Browser reminder alerts enabled!');
    }
    renderReminders(container, app);
  });

  container.querySelectorAll('[data-open-lead]').forEach((el) => {
    el.addEventListener('click', () => app.openLeadDrawer(el.dataset.openLead));
  });

  container.querySelectorAll('[data-rem-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => app.toggleReminder(btn.dataset.remToggle, btn.dataset.remDone === '1'));
  });

  container.querySelectorAll('[data-snooze]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [id, hrs] = btn.dataset.snooze.split(':');
      app.snoozeReminder(id, Number(hrs));
    });
  });

  container.querySelectorAll('[data-rem-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const data = await api(`/api/reminders/${encodeURIComponent(btn.dataset.remDel)}`, { method: 'DELETE' });
        app.state.reminders = app.state.reminders.filter((r) => r.id !== btn.dataset.remDel);
        app.state.stats = data.stats;
        app.updateBadges();
        renderReminders(container, app);
        showToast('Reminder deleted');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
