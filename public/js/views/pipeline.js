import {
  api,
  esc,
  STAGES,
  STAGE_MAP,
  channelBadge,
  tierBadge,
  scorePill,
  relativeTime,
} from '../api.js';
import { showToast } from '../components/modals.js';

export function renderPipeline(container, app) {
  const f = app.pipelineFilter;
  const leads = app.state.leads.filter((l) => {
    if (f.source && f.source !== 'all' && l.source !== f.source) return false;
    if (f.tier && f.tier !== 'all' && l.tier !== f.tier) return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      const hay = `${l.name} ${l.phone} ${l.campaign} ${l.preferredLocation} ${l.propertyType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  container.innerHTML = `
    <div class="toolbar">
      <div class="toolbar-filters">
        <div class="segmented" role="tablist" aria-label="View mode">
          <button class="seg-btn ${f.mode === 'kanban' ? 'active' : ''}" data-mode="kanban">Board</button>
          <button class="seg-btn ${f.mode === 'table' ? 'active' : ''}" data-mode="table">Table</button>
        </div>
        <select class="select" id="pf-source" style="width:auto;height:34px;padding:4px 10px;">
          <option value="all" ${f.source === 'all' ? 'selected' : ''}>All Channels</option>
          <option value="facebook" ${f.source === 'facebook' ? 'selected' : ''}>Facebook Ads</option>
          <option value="instagram" ${f.source === 'instagram' ? 'selected' : ''}>Instagram</option>
          <option value="whatsapp" ${f.source === 'whatsapp' ? 'selected' : ''}>WhatsApp</option>
        </select>
        <select class="select" id="pf-tier" style="width:auto;height:34px;padding:4px 10px;">
          <option value="all" ${f.tier === 'all' ? 'selected' : ''}>All Interest Tiers</option>
          <option value="hot" ${f.tier === 'hot' ? 'selected' : ''}>Hot / Interested</option>
          <option value="warm" ${f.tier === 'warm' ? 'selected' : ''}>Warm / Follow-up</option>
          <option value="pending" ${f.tier === 'pending' ? 'selected' : ''}>Awaiting Survey</option>
          <option value="not_interested" ${f.tier === 'not_interested' ? 'selected' : ''}>Not Interested</option>
        </select>
        <input class="input" id="pf-q" placeholder="Filter name, area, campaign…" value="${esc(f.q || '')}" style="width:210px;height:34px;" />
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="muted" style="font-size:12.5px;">Showing <strong>${leads.length}</strong> of ${app.state.leads.length}</span>
        <a class="btn btn-secondary btn-sm" href="/api/export/csv" download>Export CSV</a>
      </div>
    </div>

    ${f.mode === 'table' ? renderTable(leads) : renderKanban(leads)}
  `;

  container.querySelectorAll('[data-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      f.mode = b.dataset.mode;
      renderPipeline(container, app);
    });
  });

  container.querySelector('#pf-source').addEventListener('change', (e) => {
    f.source = e.target.value;
    renderPipeline(container, app);
  });
  container.querySelector('#pf-tier').addEventListener('change', (e) => {
    f.tier = e.target.value;
    renderPipeline(container, app);
  });
  const qInput = container.querySelector('#pf-q');
  qInput.addEventListener('input', (e) => {
    f.q = e.target.value;
    renderPipeline(container, app);
    const next = container.querySelector('#pf-q');
    next.focus();
    next.setSelectionRange(next.value.length, next.value.length);
  });

  container.querySelectorAll('[data-open-lead]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('select, button, a')) return;
      app.openLeadDrawer(el.dataset.openLead);
    });
  });

  container.querySelectorAll('[data-stage-select]').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      const leadId = sel.dataset.stageSelect;
      try {
        const data = await api(`/api/leads/${encodeURIComponent(leadId)}`, {
          method: 'PATCH',
          body: { stage: e.target.value },
        });
        app.replaceLead(data.lead, data.stats);
        renderPipeline(container, app);
        showToast(`Moved to ${STAGE_MAP[e.target.value]?.label || e.target.value}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-quick-wa]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const leadId = btn.dataset.quickWa;
      try {
        const data = await api(`/api/leads/${encodeURIComponent(leadId)}/send-questionnaire`, { method: 'POST' });
        app.replaceLead(data.lead, data.stats);
        renderPipeline(container, app);
        showToast('WhatsApp questionnaire sent & logged');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  // Drag and Drop for Kanban
  let draggedId = null;
  container.querySelectorAll('.lead-card[draggable="true"]').forEach((card) => {
    card.addEventListener('dragstart', () => {
      draggedId = card.dataset.openLead;
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      container.querySelectorAll('.kanban-col').forEach((c) => c.classList.remove('drag-over'));
    });
  });

  container.querySelectorAll('.kanban-col').forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      col.classList.add('drag-over');
    });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const targetStage = col.dataset.stage;
      if (!draggedId || !targetStage) return;
      const lead = app.state.leads.find((l) => l.id === draggedId);
      if (!lead || lead.stage === targetStage) return;
      try {
        const data = await api(`/api/leads/${encodeURIComponent(draggedId)}`, {
          method: 'PATCH',
          body: { stage: targetStage },
        });
        app.replaceLead(data.lead, data.stats);
        renderPipeline(container, app);
        showToast(`Moved ${lead.name} to ${STAGE_MAP[targetStage]?.label}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function renderKanban(leads) {
  return `
    <div class="kanban-board">
      ${STAGES.map((stage) => {
        const colLeads = leads
          .filter((l) => l.stage === stage.id)
          .sort((a, b) => (b.score || 0) - (a.score || 0));
        return `
          <div class="kanban-col" data-stage="${stage.id}">
            <div class="kanban-col-head">
              <div class="kanban-col-title">
                <span class="stage-dot" style="background:${stage.color};"></span>
                <span>${esc(stage.label)}</span>
              </div>
              <span class="kanban-col-count">${colLeads.length}</span>
            </div>
            <div class="kanban-cards">
              ${
                colLeads.length === 0
                  ? `<div class="muted" style="font-size:11.5px;text-align:center;padding:18px 8px;">Drop lead here</div>`
                  : colLeads
                      .map(
                        (l) => `
                      <article class="lead-card" draggable="true" data-open-lead="${esc(l.id)}">
                        <div class="lead-card-top">
                          <div class="lead-card-name">${esc(l.name)}</div>
                          ${scorePill(l.score)}
                        </div>
                        <div class="lead-card-campaign truncate">${esc(l.campaign || 'Direct Inquiry')}</div>
                        <div class="lead-card-meta">
                          ${l.budgetLabel ? `<span class="tag-chip mono">${esc(l.budgetLabel)}</span>` : ''}
                          ${l.preferredLocation ? `<span class="tag-chip">${esc(l.preferredLocation)}</span>` : ''}
                          ${l.timeline ? `<span class="tag-chip">${esc(l.timeline)}</span>` : ''}
                        </div>
                        <div class="lead-card-foot">
                          ${channelBadge(l.source)}
                          <div style="display:flex;align-items:center;gap:5px;">
                            ${
                              l.stage === 'new'
                                ? `<button class="btn btn-wa btn-xs" style="height:22px;padding:0 7px;font-size:10.5px;" data-quick-wa="${esc(l.id)}">Send WA</button>`
                                : `<span class="muted" style="font-size:11px;">${esc(relativeTime(l.lastContactAt))}</span>`
                            }
                          </div>
                        </div>
                      </article>
                    `
                      )
                      .join('')
              }
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderTable(leads) {
  return `
    <div class="card table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Lead</th>
            <th>Channel</th>
            <th>Stage</th>
            <th>Interest</th>
            <th>Score</th>
            <th>Budget</th>
            <th>Locality</th>
            <th>Last Activity</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${
            leads.length === 0
              ? `<tr><td colspan="9" class="empty-state">No leads match these filters.</td></tr>`
              : leads
                  .map(
                    (l) => `
                  <tr data-open-lead="${esc(l.id)}">
                    <td>
                      <div style="font-weight:700;">${esc(l.name)}</div>
                      <div class="muted mono" style="font-size:11.5px;">${esc(l.phone || '—')}</div>
                    </td>
                    <td>${channelBadge(l.source)}</td>
                    <td>
                      <select class="select" data-stage-select="${esc(l.id)}" style="height:28px;padding:2px 7px;font-size:12px;width:auto;">
                        ${STAGES.map((s) => `<option value="${s.id}" ${s.id === l.stage ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
                      </select>
                    </td>
                    <td>${tierBadge(l.tier)}</td>
                    <td>${scorePill(l.score)}</td>
                    <td class="mono" style="font-size:12px;">${esc(l.budgetLabel || '—')}</td>
                    <td>${esc(l.preferredLocation || '—')}</td>
                    <td class="muted" style="font-size:12px;">${esc(relativeTime(l.lastContactAt))}</td>
                    <td><button class="btn btn-wa btn-xs" data-quick-wa="${esc(l.id)}">WA Survey</button></td>
                  </tr>
                `
                  )
                  .join('')
          }
        </tbody>
      </table>
    </div>
  `;
}
