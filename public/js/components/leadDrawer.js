import {
  api,
  esc,
  STAGES,
  channelBadge,
  tierBadge,
  scorePill,
  relativeTime,
  formatDateTime,
  buildWaLink,
} from '../api.js';
import { showToast, openNewReminderModal } from './modals.js';

let activeTab = 'overview';

export function closeLeadDrawer(app) {
  app.activeDrawerLeadId = null;
  document.getElementById('drawer-backdrop').hidden = true;
  document.getElementById('lead-drawer').hidden = true;
}

export async function openLeadDrawer(app, leadId, tab = null) {
  if (tab) activeTab = tab;
  app.activeDrawerLeadId = leadId;
  const drawer = document.getElementById('lead-drawer');
  const backdrop = document.getElementById('drawer-backdrop');

  backdrop.hidden = false;
  drawer.hidden = false;
  backdrop.onclick = () => closeLeadDrawer(app);

  let detail;
  try {
    detail = await api(`/api/leads/${encodeURIComponent(leadId)}`);
  } catch (err) {
    drawer.innerHTML = `<div class="drawer-head"><strong>Error</strong></div><div class="drawer-body">${esc(err.message)}</div>`;
    return;
  }

  const lead = detail.lead;
  const matches = detail.matchedProperties || [];
  const leadRems = detail.reminders || [];
  const qConfig = app.state.questionnaire;
  const props = app.state.properties || [];

  drawer.innerHTML = `
    <div class="drawer-head">
      <div style="min-width:0;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:5px;">
          <h2 style="margin:0;font-size:18px;font-weight:700;">${esc(lead.name)}</h2>
          ${scorePill(lead.score)}
          ${tierBadge(lead.tier)}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--ink-secondary);">
          ${channelBadge(lead.source)}
          <span class="mono">${esc(lead.phone || 'No phone')}</span>
          ${lead.email ? `<span>· ${esc(lead.email)}</span>` : ''}
        </div>
      </div>
      <button class="icon-btn" id="drawer-close" aria-label="Close drawer">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
      </button>
    </div>

    <div style="padding:10px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--bg-surface);">
      <select class="select" id="drawer-stage" style="width:auto;min-width:155px;height:32px;padding:4px 8px;font-weight:600;">
        ${STAGES.map((s) => `<option value="${s.id}" ${s.id === lead.stage ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
      </select>
      <button class="btn btn-wa btn-sm" id="drawer-send-wa">Send WA Survey</button>
      <a class="btn btn-secondary btn-sm" href="${esc(buildWaLink(lead.phone, `Hi ${lead.name.split(' ')[0]}, following up regarding your property inquiry.`))}" target="_blank" rel="noopener">Open WhatsApp</a>
      <button class="btn btn-secondary btn-sm" id="drawer-add-rem">+ Reminder</button>
    </div>

    <div class="drawer-tabs">
      <button class="drawer-tab ${activeTab === 'overview' ? 'active' : ''}" data-dtab="overview">Overview</button>
      <button class="drawer-tab ${activeTab === 'survey' ? 'active' : ''}" data-dtab="survey">Questionnaire</button>
      <button class="drawer-tab ${activeTab === 'messages' ? 'active' : ''}" data-dtab="messages">Thread (${(lead.messages || []).length})</button>
      <button class="drawer-tab ${activeTab === 'matches' ? 'active' : ''}" data-dtab="matches">Matches (${matches.length})</button>
    </div>

    <div class="drawer-body" id="drawer-body">
      ${renderDrawerTab(activeTab, lead, qConfig, leadRems, matches, props)}
    </div>
  `;

  drawer.querySelector('#drawer-close').addEventListener('click', () => closeLeadDrawer(app));

  drawer.querySelectorAll('.drawer-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.dtab;
      openLeadDrawer(app, leadId, activeTab);
    });
  });

  drawer.querySelector('#drawer-stage').addEventListener('change', async (e) => {
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body: { stage: e.target.value },
      });
      app.replaceLead(data.lead, data.stats);
      app.render();
      showToast(`Moved ${lead.name} to ${STAGES.find((s) => s.id === e.target.value)?.label}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelector('#drawer-send-wa').addEventListener('click', async () => {
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}/send-questionnaire`, { method: 'POST' });
      app.replaceLead(data.lead, data.stats);
      app.render();
      openLeadDrawer(app, leadId, 'messages');
      showToast(
        data.deliveryMode === 'live'
          ? 'WhatsApp questionnaire sent via Cloud API'
          : 'Questionnaire logged (simulated mode — connect WA API for live send)'
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelector('#drawer-add-rem').addEventListener('click', () => openNewReminderModal(app, leadId));

  // Tab-specific handlers
  drawer.querySelector('#form-add-note')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ta = e.target.querySelector('textarea');
    const text = ta.value.trim();
    if (!text) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}/notes`, {
        method: 'POST',
        body: { text },
      });
      app.replaceLead(data.lead);
      openLeadDrawer(app, leadId, 'overview');
      showToast('Note saved');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelector('#drawer-delete-lead')?.addEventListener('click', async () => {
    if (!window.confirm(`Delete lead "${lead.name}" and its reminders?`)) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}`, { method: 'DELETE' });
      app.state.leads = app.state.leads.filter((l) => l.id !== leadId);
      app.state.reminders = app.state.reminders.filter((r) => r.leadId !== leadId);
      app.state.stats = data.stats;
      closeLeadDrawer(app);
      app.render();
      showToast(`Deleted ${lead.name}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelector('#form-drawer-survey')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = Object.fromEntries(new FormData(e.target).entries());
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}/questionnaire`, {
        method: 'POST',
        body: { answers, autoCreateReminder: true, logMessage: true },
      });
      app.replaceLead(data.lead, data.stats);
      const remData = await api('/api/reminders');
      app.state.reminders = remData.reminders;
      app.render();
      openLeadDrawer(app, leadId, 'survey');
      showToast(`Auto-scored ${data.evaluation.score}/100 → ${data.evaluation.tier.toUpperCase()}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelector('#form-drawer-msg')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const text = String(fd.get('text') || '').trim();
    const channel = fd.get('channel') || 'whatsapp';
    if (!text) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}/messages`, {
        method: 'POST',
        body: { text, channel, direction: 'out' },
      });
      app.replaceLead(data.lead, data.stats);
      app.render();
      openLeadDrawer(app, leadId, 'messages');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  drawer.querySelectorAll('[data-rem-done]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const remId = btn.dataset.remDone;
      await app.toggleReminder(remId, true);
      openLeadDrawer(app, leadId, activeTab);
    });
  });

  drawer.querySelectorAll('[data-assign-prop]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const propId = btn.dataset.assignProp;
      const data = await api(`/api/leads/${encodeURIComponent(leadId)}`, {
        method: 'PATCH',
        body: { propertyInterestId: propId },
      });
      app.replaceLead(data.lead, data.stats);
      app.render();
      openLeadDrawer(app, leadId, 'matches');
      showToast('Updated interested property');
    });
  });
}

function renderDrawerTab(tab, lead, qConfig, leadRems, matches, props) {
  if (tab === 'survey') {
    return `
      <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:-4px;">
        Capture or update the lead's WhatsApp questionnaire replies below. Saving recalculates their score, sorts them into <strong>Hot / Warm / Not Interested</strong>, and auto-schedules a follow-up reminder.
      </div>
      <form id="form-drawer-survey" style="display:flex;flex-direction:column;gap:12px;">
        ${(qConfig.questions || [])
          .map((q) => {
            const cur = lead.answers?.[q.id] || '';
            return `
              <div class="field">
                <label>${esc(q.text)}</label>
                <select class="select" name="${esc(q.id)}">
                  <option value="">— Not answered —</option>
                  ${(q.options || [])
                    .map(
                      (o) =>
                        `<option value="${esc(o.id)}" ${cur === o.id ? 'selected' : ''}>${esc(o.label)} (${o.disqualify ? 'Disqualify' : `+${o.score} pts`})</option>`
                    )
                    .join('')}
                </select>
              </div>
            `;
          })
          .join('')}
        <button class="btn btn-primary" type="submit">Save Answers &amp; Re-Score Lead</button>
      </form>
    `;
  }

  if (tab === 'messages') {
    const msgs = lead.messages || [];
    return `
      <div style="display:flex;flex-direction:column;gap:9px;min-height:220px;">
        ${
          msgs.length === 0
            ? '<div class="empty-state">No messages yet.</div>'
            : msgs
                .map(
                  (m) => `
                <div class="msg-bubble ${m.direction === 'out' ? 'msg-out' : 'msg-in'}" style="max-width:90%;">
                  <div>${esc(m.text)}</div>
                  <div class="msg-meta">
                    <span>${esc(m.channel.toUpperCase())}</span>
                    <span>· ${esc(relativeTime(m.createdAt))}</span>
                    ${m.deliveryMode === 'simulated' ? '<span>· simulated</span>' : ''}
                  </div>
                </div>
              `
                )
                .join('')
        }
      </div>
      <form id="form-drawer-msg" class="card card-pad" style="display:flex;flex-direction:column;gap:8px;margin-top:auto;">
        <div style="display:flex;gap:8px;align-items:center;">
          <select class="select" name="channel" style="width:140px;height:32px;padding:4px 8px;">
            <option value="whatsapp">WhatsApp</option>
            <option value="instagram">Instagram DM</option>
            <option value="facebook">Facebook Msg</option>
          </select>
          <span class="muted" style="font-size:11.5px;">Logs in CRM thread</span>
        </div>
        <textarea class="textarea" name="text" required placeholder="Write a reply to ${esc(lead.name)}…" style="min-height:68px;"></textarea>
        <button class="btn btn-primary btn-sm" type="submit" style="align-self:flex-end;">Send Message</button>
      </form>
    `;
  }

  if (tab === 'matches') {
    if (matches.length === 0) {
      return `<div class="empty-state">Complete the WhatsApp questionnaire (budget &amp; locality) to get automatic property matches.</div>`;
    }
    return matches
      .map(
        (p) => `
        <div class="card" style="overflow:hidden;">
          <div style="display:flex;gap:12px;padding:12px;">
            <img src="${esc(p.image)}" alt="${esc(p.title)}" style="width:92px;height:68px;object-fit:cover;border-radius:8px;flex-shrink:0;" />
            <div style="flex:1;min-width:0;">
              <div style="display:flex;justify-content:space-between;gap:6px;align-items:flex-start;">
                <strong style="font-size:13.5px;">${esc(p.title)}</strong>
                <span class="mono" style="font-weight:600;font-size:12.5px;">${esc(p.priceDisplay)}</span>
              </div>
              <div class="muted" style="font-size:12px;">${esc(p.config)} · ${esc(p.location)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">
                <span class="badge badge-success">${p.matchScore}% match</span>
                ${(p.matchReasons || []).map((r) => `<span class="tag-chip">${esc(r)}</span>`).join('')}
              </div>
            </div>
          </div>
          <div style="padding:8px 12px;border-top:1px solid var(--border);background:var(--bg-subtle);display:flex;justify-content:space-between;align-items:center;">
            <span class="muted" style="font-size:11.5px;">${esc(p.possession)}</span>
            ${
              lead.propertyInterestId === p.id
                ? `<span class="badge badge-success">Assigned</span>`
                : `<button class="btn btn-secondary btn-xs" data-assign-prop="${esc(p.id)}">Assign Interest</button>`
            }
          </div>
        </div>
      `
      )
      .join('');
  }

  // Overview tab
  const linkedProp = props.find((p) => p.id === lead.propertyInterestId);
  return `
    <div class="info-kv">
      <div class="kv-box"><div class="kv-label">Campaign / Source</div><div class="kv-val">${esc(lead.campaign || '—')}</div></div>
      <div class="kv-box"><div class="kv-label">Budget Range</div><div class="kv-val mono">${esc(lead.budgetLabel || 'Not shared')}</div></div>
      <div class="kv-box"><div class="kv-label">Preferred Locality</div><div class="kv-val">${esc(lead.preferredLocation || 'Open')}</div></div>
      <div class="kv-box"><div class="kv-label">Property Type</div><div class="kv-val">${esc(lead.propertyType || '—')}</div></div>
      <div class="kv-box"><div class="kv-label">Buying Timeline</div><div class="kv-val">${esc(lead.timeline || '—')}</div></div>
      <div class="kv-box"><div class="kv-label">Financing</div><div class="kv-val">${esc(lead.financing || '—')}</div></div>
    </div>

    ${
      linkedProp
        ? `<div class="card" style="padding:10px 12px;display:flex;align-items:center;gap:12px;">
            <img src="${esc(linkedProp.image)}" alt="${esc(linkedProp.title)}" style="width:60px;height:46px;object-fit:cover;border-radius:7px;" />
            <div style="flex:1;min-width:0;">
              <div class="muted" style="font-size:11px;">Interested Property</div>
              <div style="font-weight:700;font-size:13px;">${esc(linkedProp.title)}</div>
              <div class="muted mono" style="font-size:11.5px;">${esc(linkedProp.priceDisplay)} · ${esc(linkedProp.location)}</div>
            </div>
          </div>`
        : ''
    }

    <div>
      <div class="muted" style="font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;">Tags</div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${(lead.tags || []).length ? lead.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('') : '<span class="muted">No tags</span>'}
      </div>
    </div>

    <div>
      <div class="section-heading" style="margin-top:0;">
        <h3>Upcoming Reminders</h3>
      </div>
      ${
        leadRems.filter((r) => !r.completed).length === 0
          ? '<div class="muted" style="font-size:12.5px;">No open reminders for this lead.</div>'
          : leadRems
              .filter((r) => !r.completed)
              .map(
                (r) => `
              <div class="card" style="padding:10px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div>
                  <div style="font-weight:600;font-size:13px;">${esc(r.title)}</div>
                  <div class="muted" style="font-size:11.5px;">${esc(formatDateTime(r.dueAt))} · ${esc(r.type.replace('_', ' '))}</div>
                </div>
                <button class="btn btn-secondary btn-xs" data-rem-done="${esc(r.id)}">Done</button>
              </div>
            `
              )
              .join('')
      }
    </div>

    <div>
      <div class="section-heading" style="margin-top:0;"><h3>Internal Notes</h3></div>
      <form id="form-add-note" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">
        <textarea class="textarea" placeholder="Add call summary, site visit preference, or negotiation note…" style="min-height:60px;"></textarea>
        <button class="btn btn-secondary btn-sm" type="submit" style="align-self:flex-end;">Save Note</button>
      </form>
      ${(lead.notes || [])
        .map(
          (n) => `
          <div style="background:var(--bg-subtle);border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin-bottom:7px;font-size:12.5px;">
            <div>${esc(n.text)}</div>
            <div class="muted" style="font-size:11px;margin-top:4px;">${esc(formatDateTime(n.createdAt))}</div>
          </div>
        `
        )
        .join('')}
    </div>

    <div class="divider"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <span class="muted" style="font-size:11.5px;">Created ${esc(formatDateTime(lead.createdAt))}</span>
      <button class="btn btn-danger-soft btn-xs" id="drawer-delete-lead">Delete Lead</button>
    </div>
  `;
}
