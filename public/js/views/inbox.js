import {
  api,
  esc,
  channelBadge,
  tierBadge,
  scorePill,
  relativeTime,
  formatDateTime,
  buildWaLink,
  STAGE_MAP,
} from '../api.js';
import { showToast, openNewReminderModal } from '../components/modals.js';

let inboxChannel = 'all';
let selectedLeadId = null;
let mobileShowThread = false;

export function renderInbox(container, app) {
  const leads = [...app.state.leads]
    .filter((l) => {
      if (inboxChannel === 'all') return true;
      return l.source === inboxChannel || (l.messages || []).some((m) => m.channel === inboxChannel);
    })
    .sort((a, b) => new Date(b.lastContactAt) - new Date(a.lastContactAt));

  if (!selectedLeadId || !leads.some((l) => l.id === selectedLeadId)) {
    selectedLeadId = leads[0]?.id || null;
  }
  const active = app.state.leads.find((l) => l.id === selectedLeadId) || null;
  const templates = app.state.templates || [];
  const agentWa = app.state.config?.agent?.whatsappNumber || '';
  const propMap = Object.fromEntries(app.state.properties.map((p) => [p.id, p]));

  container.innerHTML = `
    <div class="inbox-layout ${mobileShowThread ? 'show-thread' : ''}">
      <!-- Conversation list -->
      <aside class="inbox-sidebar">
        <div class="inbox-tabs">
          <button class="inbox-tab ${inboxChannel === 'all' ? 'active' : ''}" data-ich="all">All</button>
          <button class="inbox-tab ${inboxChannel === 'whatsapp' ? 'active' : ''}" data-ich="whatsapp">WhatsApp</button>
          <button class="inbox-tab ${inboxChannel === 'instagram' ? 'active' : ''}" data-ich="instagram">Instagram</button>
          <button class="inbox-tab ${inboxChannel === 'facebook' ? 'active' : ''}" data-ich="facebook">Facebook</button>
        </div>
        <div class="inbox-list">
          ${
            leads.length === 0
              ? `<div class="empty-state">No conversations on this channel.</div>`
              : leads
                  .map((l) => {
                    const lastMsg = (l.messages || [])[l.messages.length - 1];
                    return `
                      <button class="inbox-item ${l.id === selectedLeadId ? 'active' : ''}" data-sel-lead="${esc(l.id)}">
                        <div class="inbox-item-top">
                          <strong class="truncate" style="font-size:13px;">${esc(l.name)}</strong>
                          <span class="muted" style="font-size:10.5px;flex-shrink:0;">${esc(relativeTime(l.lastContactAt))}</span>
                        </div>
                        <div class="inbox-preview">${esc(lastMsg ? lastMsg.text : l.campaign || 'No messages yet')}</div>
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px;">
                          ${channelBadge(l.source)}
                          <div style="display:flex;align-items:center;gap:5px;">
                            ${scorePill(l.score)}
                            ${l.unreadCount > 0 ? `<span class="nav-badge nav-badge-wa" style="margin-left:0;">${l.unreadCount}</span>` : ''}
                          </div>
                        </div>
                      </button>
                    `;
                  })
                  .join('')
          }
        </div>
      </aside>

      <!-- Active Thread -->
      <section class="inbox-thread">
        ${
          !active
            ? `<div class="empty-state">Select a conversation to view messages.</div>`
            : `
              <div class="thread-head">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <button type="button" class="btn btn-ghost btn-xs inbox-back-btn" id="inbox-back-list" aria-label="Back to conversations">← Back</button>
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <strong style="font-size:15px;">${esc(active.name)}</strong>
                      ${tierBadge(active.tier)}
                    </div>
                    <div class="muted mono truncate" style="font-size:11.5px;">${esc(active.phone || 'No phone')} · ${esc(active.campaign || '')}</div>
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button class="btn btn-wa btn-xs" id="inbox-send-survey">Send Survey</button>
                  <a class="btn btn-secondary btn-xs" href="${esc(buildWaLink(active.phone))}" target="_blank" rel="noopener">wa.me</a>
                  <button class="btn btn-secondary btn-xs" id="inbox-open-drawer">Details</button>
                </div>
              </div>

              <div class="thread-messages" id="thread-messages">
                ${(active.messages || [])
                  .map(
                    (m) => `
                    <div class="msg-bubble ${m.direction === 'out' ? 'msg-out' : 'msg-in'}">
                      <div>${esc(m.text)}</div>
                      <div class="msg-meta">
                        <span>${esc(m.channel.toUpperCase())}</span>
                        <span>· ${esc(formatDateTime(m.createdAt))}</span>
                        ${m.deliveryMode === 'simulated' ? '<span>· simulated</span>' : ''}
                      </div>
                    </div>
                  `
                  )
                  .join('')}
              </div>

              <form class="thread-composer" id="inbox-composer">
                <div class="template-strip">
                  ${templates
                    .map((t) => {
                      const propName = propMap[active.propertyInterestId]?.title || 'our featured property';
                      const filled = t.body
                        .replace(/\{\{name\}\}/g, active.name.split(' ')[0])
                        .replace(/\{\{property\}\}/g, propName)
                        .replace(/\{\{agent_wa\}\}/g, agentWa);
                      return `<button type="button" class="btn btn-ghost btn-xs" data-tpl="${esc(filled)}">${esc(t.name)}</button>`;
                    })
                    .join('')}
                </div>
                <div class="composer-row">
                  <select class="select" name="channel" style="width:128px;height:40px;">
                    <option value="whatsapp">WhatsApp</option>
                    <option value="instagram">Instagram</option>
                    <option value="facebook">Facebook</option>
                  </select>
                  <textarea class="textarea" name="text" id="inbox-text" placeholder="Reply to ${esc(active.name)}…" rows="1" required></textarea>
                  <button class="btn btn-primary" type="submit" style="height:40px;">Send</button>
                </div>
              </form>
            `
        }
      </section>

      <!-- Lead Context Side Panel -->
      <aside class="inbox-context">
        ${
          !active
            ? ''
            : `
              <div>
                <div class="muted" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;">Lead Summary</div>
                <div style="font-weight:700;font-size:15px;margin-top:4px;">${esc(active.name)}</div>
                <div class="muted" style="font-size:12px;">Stage: <strong>${esc(STAGE_MAP[active.stage]?.label || active.stage)}</strong></div>
              </div>
              <div class="kv-box">
                <div class="kv-label">Lead Score</div>
                <div class="kv-val" style="display:flex;align-items:center;gap:8px;margin-top:4px;">
                  ${scorePill(active.score)} ${tierBadge(active.tier)}
                </div>
              </div>
              <div class="kv-box">
                <div class="kv-label">Budget</div>
                <div class="kv-val mono">${esc(active.budgetLabel || 'Unknown')}</div>
              </div>
              <div class="kv-box">
                <div class="kv-label">Preferred Locality</div>
                <div class="kv-val">${esc(active.preferredLocation || 'Open')}</div>
              </div>
              <div class="kv-box">
                <div class="kv-label">Timeline</div>
                <div class="kv-val">${esc(active.timeline || '—')}</div>
              </div>
              <div class="kv-box">
                <div class="kv-label">Property Interest</div>
                <div class="kv-val">${esc(propMap[active.propertyInterestId]?.title || 'Not assigned')}</div>
              </div>
              <div style="display:flex;flex-direction:column;gap:7px;margin-top:auto;">
                <button class="btn btn-primary btn-sm" id="ctx-schedule-rem">+ Schedule Reminder</button>
                <button class="btn btn-secondary btn-sm" id="ctx-score-survey">Score Questionnaire</button>
              </div>
            `
        }
      </aside>
    </div>
  `;

  const threadEl = container.querySelector('#thread-messages');
  if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;

  container.querySelectorAll('[data-ich]').forEach((tab) => {
    tab.addEventListener('click', () => {
      inboxChannel = tab.dataset.ich;
      renderInbox(container, app);
    });
  });

  container.querySelector('#inbox-back-list')?.addEventListener('click', () => {
    mobileShowThread = false;
    renderInbox(container, app);
  });

  container.querySelectorAll('[data-sel-lead]').forEach((item) => {
    item.addEventListener('click', async () => {
      selectedLeadId = item.dataset.selLead;
      mobileShowThread = true;
      const lead = app.state.leads.find((l) => l.id === selectedLeadId);
      if (lead && lead.unreadCount > 0) {
        const data = await api(`/api/leads/${encodeURIComponent(lead.id)}`, {
          method: 'PATCH',
          body: { unreadCount: 0 },
        });
        app.replaceLead(data.lead, data.stats);
        app.updateBadges();
      }
      renderInbox(container, app);
    });
  });

  container.querySelectorAll('[data-tpl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ta = container.querySelector('#inbox-text');
      if (ta) {
        ta.value = btn.dataset.tpl;
        ta.focus();
      }
    });
  });

  container.querySelector('#inbox-send-survey')?.addEventListener('click', async () => {
    if (!active) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(active.id)}/send-questionnaire`, { method: 'POST' });
      app.replaceLead(data.lead, data.stats);
      renderInbox(container, app);
      showToast('WhatsApp questionnaire sent');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#inbox-open-drawer')?.addEventListener('click', () => {
    if (active) app.openLeadDrawer(active.id, 'overview');
  });
  container.querySelector('#ctx-score-survey')?.addEventListener('click', () => {
    if (active) app.openLeadDrawer(active.id, 'survey');
  });
  container.querySelector('#ctx-schedule-rem')?.addEventListener('click', () => {
    if (active) openNewReminderModal(app, active.id);
  });

  container.querySelector('#inbox-composer')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!active) return;
    const fd = new FormData(e.target);
    const text = String(fd.get('text') || '').trim();
    const channel = fd.get('channel') || 'whatsapp';
    if (!text) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(active.id)}/messages`, {
        method: 'POST',
        body: { text, channel, direction: 'out' },
      });
      app.replaceLead(data.lead, data.stats);
      renderInbox(container, app);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
