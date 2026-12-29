import {
  api,
  esc,
  formatINRFromLakhs,
  relativeTime,
  formatDateTime,
  channelBadge,
  tierBadge,
  scorePill,
  buildWaLink,
} from '../api.js';
import { openNewReminderModal, openSimulateMetaLeadModal } from '../components/modals.js';

export function renderToday(container, app) {
  const { stats, leads, reminders, config } = app.state;
  const leadMap = Object.fromEntries(leads.map((l) => [l.id, l]));
  const now = Date.now();
  const endToday = new Date();
  endToday.setHours(23, 59, 59, 999);

  const openRems = reminders
    .filter((r) => !r.completed)
    .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));

  const urgentRems = openRems.filter((r) => new Date(r.dueAt).getTime() <= endToday.getTime());
  const recentLeads = [...leads]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 6);

  const totalSrc = Math.max(1, stats.totalLeads || 1);
  const srcList = [
    { key: 'facebook', label: 'Facebook Lead Ads', count: stats.bySource?.facebook || 0, color: 'var(--ch-fb)' },
    { key: 'instagram', label: 'Instagram Ads & DMs', count: stats.bySource?.instagram || 0, color: 'var(--ch-ig)' },
    { key: 'whatsapp', label: 'WhatsApp Inbound', count: stats.bySource?.whatsapp || 0, color: 'var(--ch-wa)' },
  ];

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (config?.agent?.name || 'there').split(' ')[0];

  container.innerHTML = `
    <div class="hero-greeting">
      <div>
        <h2 class="hero-title">${greeting}, ${esc(firstName)}</h2>
        <p class="hero-sub">
          ${stats.overdueCount > 0 ? `<strong style="color:var(--hot);">${stats.overdueCount} overdue</strong> · ` : ''}
          <strong>${stats.dueTodayCount}</strong> reminders due today · <strong>${stats.hotLeads}</strong> hot buyers ready to close.
        </p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-secondary btn-sm" id="today-add-rem">+ Schedule Reminder</button>
        <button class="btn btn-wa btn-sm" id="today-go-survey">Open WA Simulator</button>
      </div>
    </div>

    <div class="quote-box" id="today-quote-box" aria-label="Daily motivational quote">
      <div class="quote-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.5 6C6.46 6 4 8.46 4 11.5V18h6v-6H7c0-1.66 1.34-3 3-3V6zm10 0c-3.04 0-5.5 2.46-5.5 5.5V18h6v-6h-3c0-1.66 1.34-3 3-3V6z"/></svg>
      </div>
      <div class="quote-content">
        <p class="quote-text" id="today-quote-text">Fetching today's dose of motivation…</p>
        <div class="quote-meta">
          <span id="today-quote-author">Daily sales &amp; progress note</span>
          <span class="quote-source" id="today-quote-source"></span>
        </div>
      </div>
      <button class="icon-btn quote-refresh-btn" id="today-quote-refresh" type="button" title="New quote" aria-label="Load another quote">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
      </button>
    </div>

    <div class="kpi-row">
      <div class="kpi-card kpi-accent-hot" data-nav="reminders">
        <div class="kpi-label"><span>Reminders Due</span><span>${stats.overdueCount > 0 ? `${stats.overdueCount} late` : 'On track'}</span></div>
        <div class="kpi-value">${stats.overdueCount + stats.dueTodayCount}</div>
        <div class="kpi-meta">${stats.overdueCount} overdue · ${stats.dueTodayCount} later today</div>
      </div>
      <div class="kpi-card" data-nav="pipeline" data-tier="hot">
        <div class="kpi-label"><span>Hot / Interested</span></div>
        <div class="kpi-value">${stats.hotLeads}</div>
        <div class="kpi-meta">${stats.warmLeads} warm nurture leads</div>
      </div>
      <div class="kpi-card" data-nav="pipeline" data-tier="pending">
        <div class="kpi-label"><span>Awaiting Survey</span></div>
        <div class="kpi-value">${stats.pendingQuestionnaire}</div>
        <div class="kpi-meta">${stats.notInterested} sorted out (cold)</div>
      </div>
      <div class="kpi-card kpi-accent-primary" data-nav="pipeline">
        <div class="kpi-label"><span>Active Pipeline</span></div>
        <div class="kpi-value">${formatINRFromLakhs(stats.pipelineValueLakhs)}</div>
        <div class="kpi-meta">${formatINRFromLakhs(stats.closedValueLakhs)} closed won</div>
      </div>
      <div class="kpi-card" data-nav="inbox">
        <div class="kpi-label"><span>Unread Messages</span></div>
        <div class="kpi-value">${stats.unreadMessages}</div>
        <div class="kpi-meta">${stats.siteVisits} site visits scheduled</div>
      </div>
    </div>

    <div class="today-grid">
      <!-- Priority Follow-up Queue -->
      <section class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Today's Follow-up Queue</h3>
            <div class="card-subtitle">Call, message on WhatsApp, snooze, or check off right here</div>
          </div>
          <button class="btn btn-ghost btn-xs" data-nav="reminders">View all →</button>
        </div>
        <div class="reminder-list">
          ${
            urgentRems.length === 0
              ? `<div class="empty-state">All caught up for today! No overdue or due-today reminders.</div>`
              : urgentRems
                  .map((r) => {
                    const lead = leadMap[r.leadId];
                    const isOverdue = new Date(r.dueAt).getTime() < now;
                    return `
                      <div class="reminder-row">
                        <button class="rem-check" data-complete-rem="${esc(r.id)}" title="Mark complete" aria-label="Mark reminder complete">
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
                        </button>
                        <div class="rem-body">
                          <div class="rem-title">${esc(r.title)}</div>
                          <div class="rem-meta">
                            <span class="${isOverdue ? 'rem-due-overdue' : 'rem-due-today'}">${isOverdue ? 'Overdue' : 'Today'} · ${esc(formatDateTime(r.dueAt))}</span>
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
                            lead?.phone
                              ? `<a class="btn btn-secondary btn-xs" href="${esc(buildWaLink(lead.phone, `Hi ${lead.name.split(' ')[0]}, quick follow-up regarding ${lead.preferredLocation || 'the property'}.`))}" target="_blank" rel="noopener">WA</a>`
                              : ''
                          }
                          <button class="btn btn-ghost btn-xs" data-snooze-rem="${esc(r.id)}" title="Snooze 2 hours">+2h</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </section>

      <!-- Right Column: Qualification Funnel + Channel Breakdown + Recent Leads -->
      <div style="display:flex;flex-direction:column;gap:16px;">
        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Questionnaire Sorting</h3>
              <div class="card-subtitle">Auto-classified from WhatsApp responses</div>
            </div>
          </div>
          <div class="funnel-grid">
            <div class="funnel-box">
              <div class="funnel-num" style="color:var(--hot);">${stats.hotLeads}</div>
              <div class="funnel-lbl">Hot</div>
            </div>
            <div class="funnel-box">
              <div class="funnel-num" style="color:var(--warm);">${stats.warmLeads}</div>
              <div class="funnel-lbl">Warm</div>
            </div>
            <div class="funnel-box">
              <div class="funnel-num" style="color:var(--info);">${stats.pendingQuestionnaire}</div>
              <div class="funnel-lbl">Pending</div>
            </div>
            <div class="funnel-box">
              <div class="funnel-num" style="color:var(--cold);">${stats.notInterested}</div>
              <div class="funnel-lbl">Cold</div>
            </div>
          </div>
          <div class="divider"></div>
          <div class="source-bars">
            ${srcList
              .map((s) => {
                const pct = Math.round((s.count / totalSrc) * 100);
                return `
                  <div>
                    <div class="bar-item-head">
                      <span>${esc(s.label)}</span>
                      <span class="mono muted">${s.count} (${pct}%)</span>
                    </div>
                    <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${s.color};"></div></div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">Latest Incoming Leads</h3>
              <div class="card-subtitle">From Facebook, Instagram &amp; WhatsApp</div>
            </div>
            <button class="btn btn-ghost btn-xs" id="today-sim-btn">Simulate</button>
          </div>
          <div class="lead-mini-list">
            ${recentLeads
              .map(
                (l) => `
                <div class="lead-mini-row" data-open-lead="${esc(l.id)}">
                  <div style="min-width:0;">
                    <div style="display:flex;align-items:center;gap:6px;">
                      <strong class="truncate" style="font-size:13px;">${esc(l.name)}</strong>
                      ${channelBadge(l.source)}
                    </div>
                    <div class="muted truncate" style="font-size:11.5px;margin-top:2px;">
                      ${esc(l.campaign || l.preferredLocation || 'Inquiry')} · ${esc(relativeTime(l.createdAt))}
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    ${scorePill(l.score)}
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </section>
      </div>
    </div>
  `;

  container.querySelector('#today-add-rem').addEventListener('click', () => openNewReminderModal(app));
  container.querySelector('#today-go-survey').addEventListener('click', () => app.navigate('questionnaire'));
  container.querySelector('#today-sim-btn').addEventListener('click', () => openSimulateMetaLeadModal(app));

  container.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.tier) app.pipelineFilter.tier = el.dataset.tier;
      app.navigate(el.dataset.nav);
    });
  });

  container.querySelectorAll('[data-open-lead]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      app.openLeadDrawer(el.dataset.openLead);
    });
  });

  container.querySelectorAll('[data-complete-rem]').forEach((btn) => {
    btn.addEventListener('click', () => app.toggleReminder(btn.dataset.completeRem, true));
  });

  container.querySelectorAll('[data-snooze-rem]').forEach((btn) => {
    btn.addEventListener('click', () => app.snoozeReminder(btn.dataset.snoozeRem, 2));
  });

  // Daily motivational quote (sales & progress)
  const qText = container.querySelector('#today-quote-text');
  const qAuthor = container.querySelector('#today-quote-author');
  const qSource = container.querySelector('#today-quote-source');
  const qBtn = container.querySelector('#today-quote-refresh');
  const QUOTE_KEY = 'deepika_daily_quote_v1';

  const applyQuote = (q) => {
    if (!q || !qText) return;
    qText.textContent = `“${q.text}”`;
    qAuthor.textContent = `— ${q.author || 'Unknown'}`;
    qSource.textContent = q.live ? `· Daily quote (${q.source})` : '· Daily quote';
  };

  const loadDailyQuote = async (forceRefresh = false) => {
    if (!qText) return;
    const todayStr = new Date().toLocaleDateString('en-CA');
    if (!forceRefresh) {
      try {
        const cached = JSON.parse(localStorage.getItem(QUOTE_KEY) || 'null');
        if (cached && cached.date === todayStr && cached.text) {
          applyQuote(cached);
          return;
        }
      } catch {
        // ignore cache error
      }
    } else {
      qBtn.disabled = true;
      qBtn.classList.add('spinning');
    }
    try {
      const data = await api(`/api/quote/daily${forceRefresh ? '?refresh=1' : ''}`);
      if (data && data.quote) {
        applyQuote(data.quote);
        try {
          localStorage.setItem(QUOTE_KEY, JSON.stringify({ ...data.quote, date: todayStr }));
        } catch {
          // ignore storage quota
        }
      }
    } catch {
      applyQuote({
        text: 'Success is the sum of small efforts, repeated day in and day out.',
        author: 'Robert Collier',
        live: false,
      });
    } finally {
      if (qBtn) {
        qBtn.disabled = false;
        qBtn.classList.remove('spinning');
      }
    }
  };

  qBtn?.addEventListener('click', () => loadDailyQuote(true));
  loadDailyQuote(false);
}
