import { api, esc, tierBadge, scorePill } from '../api.js';
import { showToast } from '../components/modals.js';

let simLeadId = null;
let simAnswers = {};
let simStep = 0;

function calcSimPreview(qConfig, answers) {
  let score = 0;
  let disqualified = false;
  let answeredCount = 0;
  for (const q of qConfig.questions || []) {
    const val = answers[q.id];
    if (!val) continue;
    const opt = (q.options || []).find((o) => o.id === val);
    if (!opt) continue;
    answeredCount++;
    score += Number(opt.score || 0);
    if (opt.disqualify) disqualified = true;
  }
  const hot = Number(qConfig.thresholds?.hot ?? 70);
  const warm = Number(qConfig.thresholds?.warm ?? 40);
  if (disqualified) return { score: Math.min(score, 15), tier: 'not_interested', answeredCount, disqualified };
  score = Math.max(0, Math.min(100, score));
  if (answeredCount === 0) return { score: 0, tier: 'pending', answeredCount, disqualified };
  const tier = score >= hot ? 'hot' : score >= warm ? 'warm' : 'not_interested';
  return { score, tier, answeredCount, disqualified };
}

export function renderQuestionnaire(container, app) {
  const qConfig = app.state.questionnaire;
  const leads = app.state.leads || [];
  if (!simLeadId || !leads.some((l) => l.id === simLeadId)) {
    const pendingLead = leads.find((l) => l.tier === 'pending') || leads[0];
    simLeadId = pendingLead?.id || null;
  }
  const simLead = leads.find((l) => l.id === simLeadId);
  const preview = calcSimPreview(qConfig, simAnswers);
  const questions = qConfig.questions || [];
  const simDone = preview.disqualified || simStep >= questions.length;

  // Build chat transcript for phone mockup
  const firstName = (simLead?.name || 'Guest').split(' ')[0];
  const intro = (qConfig.introMessage || '')
    .replace(/\{\{name\}\}/g, firstName)
    .replace(/\{\{property\}\}/g, simLead?.campaign || 'our featured properties');

  const chatBubbles = [`<div class="wa-msg-bot">${esc(intro)}</div>`];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (i > simStep && !simAnswers[q.id]) break;
    chatBubbles.push(`<div class="wa-msg-bot">${i + 1}. ${esc(q.text)}</div>`);
    const pickedId = simAnswers[q.id];
    if (pickedId) {
      const opt = (q.options || []).find((o) => o.id === pickedId);
      if (opt) {
        chatBubbles.push(`<div class="wa-msg-user">${esc(opt.label)}</div>`);
      }
      if (opt?.disqualify) {
        chatBubbles.push(
          `<div class="wa-msg-bot">No problem at all, ${esc(firstName)}! We have marked your number so we won't disturb you. Reach out anytime you're looking.</div>`
        );
        break;
      }
    } else if (i === simStep && !simDone) {
      chatBubbles.push(`
        <div class="wa-buttons">
          ${(q.options || [])
            .map(
              (o) =>
                `<button type="button" class="wa-btn-reply" data-sim-q="${esc(q.id)}" data-sim-opt="${esc(o.id)}" data-disq="${o.disqualify ? '1' : '0'}">${esc(o.waTitle || o.label)}</button>`
            )
            .join('')}
        </div>
      `);
      break;
    }
  }
  if (simDone && !preview.disqualified && preview.answeredCount > 0) {
    chatBubbles.push(
      `<div class="wa-msg-bot">Thank you, ${esc(firstName)}! Based on your preferences I've sorted the best matching listings for you. ${
        preview.tier === 'hot'
          ? 'Our advisor will call you shortly to arrange a private viewing.'
          : 'I will share matching updates on WhatsApp as new inventory opens.'
      }</div>`
    );
  }

  container.innerHTML = `
    <div class="q-layout">
      <!-- Left: Questionnaire Builder -->
      <div>
        <div class="card card-pad" style="margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
            <div>
              <h2 style="margin:0;font-size:17px;font-weight:700;">WhatsApp Qualification Builder</h2>
              <div class="muted" style="font-size:12.5px;margin-top:2px;">
                Configure the exact questions &amp; point weights that sort leads into Hot, Warm, or Not Interested.
              </div>
            </div>
            <button class="btn btn-primary btn-sm" id="q-save-btn">Save Flow</button>
          </div>

          <div class="field" style="margin-bottom:12px;">
            <label for="q-intro">Opening WhatsApp Greeting (supports <code>{{name}}</code> and <code>{{property}}</code>)</label>
            <textarea class="textarea" id="q-intro" style="min-height:60px;">${esc(qConfig.introMessage || '')}</textarea>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="q-thresh-hot">Hot / Interested Score Threshold (≥)</label>
              <input class="input mono" id="q-thresh-hot" type="number" min="10" max="100" value="${Number(qConfig.thresholds?.hot ?? 70)}" />
            </div>
            <div class="field">
              <label for="q-thresh-warm">Warm / Follow-up Score Threshold (≥)</label>
              <input class="input mono" id="q-thresh-warm" type="number" min="5" max="95" value="${Number(qConfig.thresholds?.warm ?? 40)}" />
            </div>
          </div>

          <div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;font-size:12.5px;">
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;">
              <input type="checkbox" id="q-auto-send" ${qConfig.autoSendOnMetaLead ? 'checked' : ''} />
              Auto-send questionnaire when Meta Ad lead arrives
            </label>
            <label style="display:flex;align-items:center;gap:7px;cursor:pointer;">
              <input type="checkbox" id="q-auto-rem" ${qConfig.autoCreateReminder ? 'checked' : ''} />
              Auto-create follow-up reminder for Hot/Warm leads
            </label>
          </div>
        </div>

        <div id="q-questions-list">
          ${questions
            .map(
              (q, qi) => `
              <div class="q-card" data-qi="${qi}">
                <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
                  <span class="badge badge-pending mono">Q${qi + 1}</span>
                  <input class="input" data-q-field="text" value="${esc(q.text)}" style="font-weight:600;" aria-label="Question text" />
                  <button class="btn btn-danger-soft btn-xs" data-del-q="${qi}" title="Remove question">Remove</button>
                </div>
                <div class="muted" style="display:grid;grid-template-columns:1.4fr 0.8fr 74px 104px auto;gap:8px;font-size:10.5px;text-transform:uppercase;letter-spacing:0.04em;padding:0 2px;">
                  <span>Answer Label</span><span>WA Button</span><span>Score</span><span>Rule</span><span></span>
                </div>
                ${(q.options || [])
                  .map(
                    (o, oi) => `
                    <div class="q-opt-row" data-oi="${oi}">
                      <input class="input" data-o-field="label" value="${esc(o.label)}" style="height:32px;" />
                      <input class="input" data-o-field="waTitle" value="${esc(o.waTitle || '')}" maxlength="20" style="height:32px;" placeholder="Short btn" />
                      <input class="input mono" data-o-field="score" type="number" value="${Number(o.score || 0)}" style="height:32px;" />
                      <select class="select" data-o-field="disqualify" style="height:32px;padding:3px 6px;font-size:11.5px;">
                        <option value="0" ${!o.disqualify ? 'selected' : ''}>Score pts</option>
                        <option value="1" ${o.disqualify ? 'selected' : ''}>Disqualify</option>
                      </select>
                      <button class="btn btn-ghost btn-xs" data-del-opt="${qi}:${oi}" aria-label="Delete option">×</button>
                    </div>
                  `
                  )
                  .join('')}
                <button class="btn btn-ghost btn-xs" style="margin-top:8px;" data-add-opt="${qi}">+ Add Answer Option</button>
              </div>
            `
            )
            .join('')}
        </div>

        <button class="btn btn-secondary btn-sm" id="q-add-question">+ Add Qualification Question</button>
      </div>

      <!-- Right: Live Interactive WhatsApp Simulator -->
      <div class="wa-phone">
        <div class="wa-screen">
          <div class="wa-header">
            <div class="wa-avatar">D</div>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:700;font-size:13.5px;">WhatsApp Flow Simulator</div>
              <div style="font-size:11px;opacity:0.85;">Test sorting rules live</div>
            </div>
            <button class="btn btn-xs" id="sim-reset" style="background:rgba(255,255,255,0.18);color:#fff;border:none;">Reset</button>
          </div>

          <div style="background:#D9ECE8;padding:8px 12px;border-bottom:1px solid #C2DBD6;display:flex;align-items:center;gap:8px;">
            <span style="font-size:11px;font-weight:700;color:#0A4D43;white-space:nowrap;">Test Lead:</span>
            <select class="select" id="sim-lead-select" style="height:28px;padding:2px 7px;font-size:12px;">
              ${leads.map((l) => `<option value="${esc(l.id)}" ${l.id === simLeadId ? 'selected' : ''}>${esc(l.name)} (${esc(l.source)})</option>`).join('')}
            </select>
          </div>

          <div class="wa-chat" id="wa-sim-chat">
            ${chatBubbles.join('')}
          </div>

          <div class="wa-result-bar">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
              <div style="display:flex;align-items:center;gap:7px;">
                <span style="font-size:12px;font-weight:700;">Live Score:</span>
                ${scorePill(preview.score)}
                ${tierBadge(preview.tier)}
              </div>
              <span class="muted mono" style="font-size:11px;">${preview.answeredCount}/${questions.length} answered</span>
            </div>
            <button class="btn btn-wa btn-sm" id="sim-apply-btn" style="width:100%;" ${preview.answeredCount === 0 || !simLead ? 'disabled' : ''}>
              Apply Result to ${esc(firstName)} in CRM
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  const chatEl = container.querySelector('#wa-sim-chat');
  if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;

  function collectDraftFromDom() {
    const next = JSON.parse(JSON.stringify(app.state.questionnaire));
    next.introMessage = container.querySelector('#q-intro').value;
    next.thresholds = {
      hot: Number(container.querySelector('#q-thresh-hot').value || 70),
      warm: Number(container.querySelector('#q-thresh-warm').value || 40),
    };
    next.autoSendOnMetaLead = container.querySelector('#q-auto-send').checked;
    next.autoCreateReminder = container.querySelector('#q-auto-rem').checked;

    container.querySelectorAll('.q-card').forEach((card) => {
      const qi = Number(card.dataset.qi);
      if (!next.questions[qi]) return;
      next.questions[qi].text = card.querySelector('[data-q-field="text"]').value;
      card.querySelectorAll('.q-opt-row').forEach((row) => {
        const oi = Number(row.dataset.oi);
        const opt = next.questions[qi].options[oi];
        if (!opt) return;
        opt.label = row.querySelector('[data-o-field="label"]').value;
        opt.waTitle = row.querySelector('[data-o-field="waTitle"]').value;
        opt.score = Number(row.querySelector('[data-o-field="score"]').value || 0);
        opt.disqualify = row.querySelector('[data-o-field="disqualify"]').value === '1';
      });
    });
    app.state.questionnaire = next;
    return next;
  }

  container.querySelector('#q-save-btn').addEventListener('click', async () => {
    const draft = collectDraftFromDom();
    try {
      const data = await api('/api/questionnaire', { method: 'PUT', body: draft });
      app.state.questionnaire = data.questionnaire;
      renderQuestionnaire(container, app);
      showToast('WhatsApp questionnaire flow & scoring rules saved');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#q-add-question').addEventListener('click', () => {
    const draft = collectDraftFromDom();
    draft.questions.push({
      id: 'q_' + Date.now(),
      key: 'custom',
      shortLabel: 'Custom',
      text: 'Do you prefer a ready-to-move or under-construction home?',
      options: [
        { id: 'opt_' + Date.now() + '_1', label: 'Ready to move', waTitle: 'Ready to move', score: 15, disqualify: false },
        { id: 'opt_' + Date.now() + '_2', label: 'Under construction', waTitle: 'Under const.', score: 10, disqualify: false },
      ],
    });
    renderQuestionnaire(container, app);
  });

  container.querySelectorAll('[data-del-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const draft = collectDraftFromDom();
      draft.questions.splice(Number(btn.dataset.delQ), 1);
      renderQuestionnaire(container, app);
    });
  });

  container.querySelectorAll('[data-add-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const draft = collectDraftFromDom();
      const qi = Number(btn.dataset.addOpt);
      draft.questions[qi].options.push({
        id: 'opt_' + Date.now(),
        label: 'New option',
        waTitle: 'New option',
        score: 10,
        disqualify: false,
      });
      renderQuestionnaire(container, app);
    });
  });

  container.querySelectorAll('[data-del-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const draft = collectDraftFromDom();
      const [qi, oi] = btn.dataset.delOpt.split(':').map(Number);
      draft.questions[qi].options.splice(oi, 1);
      renderQuestionnaire(container, app);
    });
  });

  // Simulator controls
  container.querySelector('#sim-lead-select').addEventListener('change', (e) => {
    simLeadId = e.target.value;
    simAnswers = {};
    simStep = 0;
    renderQuestionnaire(container, app);
  });

  container.querySelector('#sim-reset').addEventListener('click', () => {
    simAnswers = {};
    simStep = 0;
    renderQuestionnaire(container, app);
  });

  container.querySelectorAll('[data-sim-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      collectDraftFromDom();
      simAnswers[btn.dataset.simQ] = btn.dataset.simOpt;
      if (btn.dataset.disq === '1') {
        simStep = questions.length;
      } else {
        simStep += 1;
      }
      renderQuestionnaire(container, app);
    });
  });

  container.querySelector('#sim-apply-btn').addEventListener('click', async () => {
    if (!simLead) return;
    try {
      const data = await api(`/api/leads/${encodeURIComponent(simLead.id)}/questionnaire`, {
        method: 'POST',
        body: { answers: simAnswers, autoCreateReminder: true, logMessage: true },
      });
      app.replaceLead(data.lead, data.stats);
      const remData = await api('/api/reminders');
      app.state.reminders = remData.reminders;
      simAnswers = {};
      simStep = 0;
      app.updateBadges();
      renderQuestionnaire(container, app);
      showToast(
        `${data.lead.name} sorted as ${data.evaluation.tier.toUpperCase()} (${data.evaluation.score}/100)${data.createdReminder ? ' + reminder set!' : ''}`
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
