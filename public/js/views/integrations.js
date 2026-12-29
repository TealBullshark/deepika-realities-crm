import { api, esc, formatDateTime, parseCsv, CHANNELS } from '../api.js';
import { showToast, openSimulateMetaLeadModal } from '../components/modals.js';

export function renderIntegrations(container, app) {
  const cfg = app.state.config || {};
  const meta = cfg.meta || {};
  const wa = cfg.whatsapp || {};
  const agent = cfg.agent || {};
  const logs = app.state.webhookLogs || [];
  const origin = window.location.origin;

  const metaWebhookUrl = `${origin}/api/webhooks/meta`;
  const waWebhookUrl = `${origin}/api/webhooks/whatsapp`;

  container.innerHTML = `
    <div class="int-grid">
      <!-- Facebook Card -->
      <div class="int-card">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div class="int-icon" style="background:var(--ch-fb-soft);color:var(--ch-fb);">${CHANNELS.facebook.icon}</div>
          <span class="badge ${meta.hasAccessToken ? 'badge-success' : 'badge-warm'}">${meta.hasAccessToken ? 'API Ready' : 'Simulator Mode'}</span>
        </div>
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:700;">Facebook Lead Ads</h3>
          <div class="muted" style="font-size:12.5px;margin-top:3px;">Captures instant form leads via Meta <code>leadgen</code> webhook &amp; triggers your WhatsApp questionnaire.</div>
        </div>
        <div class="muted mono" style="font-size:11.5px;">Page ID: ${esc(meta.pageId || 'Not set')}</div>
      </div>

      <!-- Instagram Card -->
      <div class="int-card">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div class="int-icon" style="background:var(--ch-ig-soft);color:var(--ch-ig);">${CHANNELS.instagram.icon}</div>
          <span class="badge ${meta.hasAccessToken ? 'badge-success' : 'badge-warm'}">${meta.hasAccessToken ? 'API Ready' : 'Simulator Mode'}</span>
        </div>
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:700;">Instagram Ads &amp; DMs</h3>
          <div class="muted" style="font-size:12.5px;margin-top:3px;">Pulls Reel/Story ad leads and incoming DMs into Unified Inbox with automatic source tagging.</div>
        </div>
        <div class="muted mono" style="font-size:11.5px;">IG Account ID: ${esc(meta.instagramAccountId || 'Not set')}</div>
      </div>

      <!-- WhatsApp Card -->
      <div class="int-card">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div class="int-icon" style="background:var(--ch-wa-soft);color:var(--ch-wa);">${CHANNELS.whatsapp.icon}</div>
          <span class="badge ${wa.hasAccessToken && wa.phoneNumberId ? 'badge-success' : 'badge-warm'}">${wa.hasAccessToken && wa.phoneNumberId ? 'Cloud API Ready' : 'Simulated + wa.me'}</span>
        </div>
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:700;">WhatsApp Business Cloud</h3>
          <div class="muted" style="font-size:12.5px;margin-top:3px;">Sends automated questionnaires and receives button replies to auto-sort Hot / Warm / Cold leads.</div>
        </div>
        <div class="muted mono" style="font-size:11.5px;">Phone ID: ${esc(wa.phoneNumberId || 'Not set')}</div>
      </div>
    </div>

    <div class="int-split">
      <!-- Left: Credentials & Webhook Setup -->
      <div style="display:flex;flex-direction:column;gap:16px;">
        <section class="card card-pad">
          <h3 class="card-title" style="margin-bottom:4px;">Webhook Endpoints (Ready for Meta App)</h3>
          <div class="muted" style="font-size:12.5px;margin-bottom:12px;">
            Register these callback URLs in <strong>Meta Developer Portal → Webhooks</strong> once exposed on HTTPS (via cloud deployment, Cloudflare Tunnel, or ngrok).
          </div>

          <div class="field" style="margin-bottom:10px;">
            <label>Facebook &amp; Instagram Callback URL</label>
            <div class="code-copy-box">
              <code>${esc(metaWebhookUrl)}</code>
              <button class="btn btn-secondary btn-xs" data-copy="${esc(metaWebhookUrl)}">Copy</button>
            </div>
          </div>

          <div class="field" style="margin-bottom:10px;">
            <label>WhatsApp Cloud API Callback URL</label>
            <div class="code-copy-box">
              <code>${esc(waWebhookUrl)}</code>
              <button class="btn btn-secondary btn-xs" data-copy="${esc(waWebhookUrl)}">Copy</button>
            </div>
          </div>

          <div class="field">
            <label>Verify Token (<code>hub.verify_token</code>)</label>
            <div class="code-copy-box">
              <code>${esc(meta.verifyToken || '')}</code>
              <button class="btn btn-secondary btn-xs" data-copy="${esc(meta.verifyToken || '')}">Copy</button>
            </div>
          </div>
        </section>

        <section class="card card-pad">
          <h3 class="card-title" style="margin-bottom:12px;">Meta API &amp; Profile Credentials</h3>
          <form id="form-integrations" class="form-grid">
            <div class="field">
              <label for="ag-name">Your Name</label>
              <input class="input" id="ag-name" name="agentName" value="${esc(agent.name || '')}" />
            </div>
            <div class="field">
              <label for="ag-wa">Your WhatsApp Number</label>
              <input class="input mono" id="ag-wa" name="agentWa" value="${esc(agent.whatsappNumber || '')}" placeholder="+91 98450 00123" />
            </div>
            <div class="field">
              <label for="ag-city">Primary City / Market</label>
              <input class="input" id="ag-city" name="agentCity" value="${esc(agent.city || '')}" />
            </div>
            <div class="field">
              <label for="meta-verify">Webhook Verify Token</label>
              <input class="input mono" id="meta-verify" name="verifyToken" value="${esc(meta.verifyToken || '')}" />
            </div>
            <div class="field">
              <label for="meta-page">Facebook Page ID</label>
              <input class="input mono" id="meta-page" name="pageId" value="${esc(meta.pageId || '')}" placeholder="e.g., 1048293847123" />
            </div>
            <div class="field">
              <label for="meta-ig">Instagram Business Account ID</label>
              <input class="input mono" id="meta-ig" name="instagramAccountId" value="${esc(meta.instagramAccountId || '')}" placeholder="e.g., 1784140012345" />
            </div>
            <div class="field form-span-2">
              <label for="meta-token">Meta Graph Access Token ${meta.hasAccessToken ? `<span class="badge badge-success">Saved ${esc(meta.accessTokenMasked)}</span>` : ''}</label>
              <input class="input mono" id="meta-token" name="metaAccessToken" type="password" placeholder="Leave blank to keep existing token" />
            </div>
            <div class="field form-span-2">
              <label for="meta-secret">Meta App Secret (HMAC-SHA256 verification) ${meta.hasAppSecret ? `<span class="badge badge-success">Saved ${esc(meta.appSecretMasked)}</span>` : ''}</label>
              <input class="input mono" id="meta-secret" name="metaAppSecret" type="password" placeholder="Leave blank to skip signature check locally" />
            </div>
            <div class="field">
              <label for="wa-phone-id">WhatsApp Phone Number ID</label>
              <input class="input mono" id="wa-phone-id" name="waPhoneNumberId" value="${esc(wa.phoneNumberId || '')}" placeholder="From Meta WA API Setup" />
            </div>
            <div class="field">
              <label for="wa-waba">WhatsApp Business Account ID</label>
              <input class="input mono" id="wa-waba" name="waBusinessId" value="${esc(wa.businessAccountId || '')}" />
            </div>
            <div class="field form-span-2">
              <label for="wa-token">WhatsApp Cloud API Access Token ${wa.hasAccessToken ? `<span class="badge badge-success">Saved ${esc(wa.accessTokenMasked)}</span>` : ''}</label>
              <input class="input mono" id="wa-token" name="waAccessToken" type="password" placeholder="Leave blank to stay in Simulated + wa.me mode" />
            </div>
            <div class="form-span-2" style="display:flex;justify-content:flex-end;margin-top:4px;">
              <button class="btn btn-primary" type="submit">Save Integration Settings</button>
            </div>
          </form>
        </section>
      </div>

      <!-- Right: Tester, Import/Export, Logs & Guide -->
      <div style="display:flex;flex-direction:column;gap:16px;">
        <section class="card card-pad">
          <h3 class="card-title" style="margin-bottom:6px;">Test Live Webhook Pipeline</h3>
          <div class="muted" style="font-size:12.5px;margin-bottom:12px;">
            Fire real test payloads into this server's Meta &amp; WhatsApp webhook endpoints to verify end-to-end lead capture and auto-reminder creation.
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" id="int-sim-meta">Simulate FB / IG Ad Lead</button>
            <button class="btn btn-wa btn-sm" id="int-sim-wa">Simulate WA Reply</button>
          </div>
        </section>

        <section class="card card-pad">
          <h3 class="card-title" style="margin-bottom:6px;">CSV Import, Export &amp; Backup</h3>
          <div class="muted" style="font-size:12.5px;margin-bottom:12px;">
            Import Meta Lead Center CSV exports directly into your pipeline, or back up all CRM data locally.
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              Import CSV
              <input type="file" id="csv-import-input" accept=".csv,text/csv" hidden />
            </label>
            <a class="btn btn-secondary btn-sm" href="/api/export/csv" download>Export Leads CSV</a>
            <a class="btn btn-secondary btn-sm" href="/api/export/json" download>Backup JSON</a>
            <button class="btn btn-danger-soft btn-sm" id="btn-reset-demo">Reset Demo Data</button>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3 class="card-title">Recent Webhook Events</h3>
            <span class="badge badge-pending mono">${logs.length}</span>
          </div>
          <div class="lead-mini-list" style="max-height:260px;overflow-y:auto;">
            ${
              logs.length === 0
                ? `<div class="empty-state">No webhook events logged yet.</div>`
                : logs
                    .slice(0, 12)
                    .map(
                      (log) => `
                      <div class="lead-mini-row" style="cursor:default;">
                        <div style="min-width:0;">
                          <div style="font-size:12.5px;font-weight:600;">${esc(log.summary)}</div>
                          <div class="muted" style="font-size:11px;">${esc(log.source)} · ${esc(log.kind)} · ${esc(formatDateTime(log.createdAt))}</div>
                        </div>
                        <span class="badge ${log.status === 'error' ? 'badge-hot' : 'badge-success'}">${esc(log.status)}</span>
                      </div>
                    `
                    )
                    .join('')
            }
          </div>
        </section>

        <section class="card card-pad">
          <h3 class="card-title" style="margin-bottom:8px;">Meta Setup Checklist</h3>
          <ol style="margin:0;padding-left:18px;font-size:12.5px;color:var(--ink-secondary);display:flex;flex-direction:column;gap:6px;">
            <li>Host this CRM on an HTTPS URL (or run a tunnel like Cloudflare Tunnel during testing).</li>
            <li>In <strong>Meta for Developers</strong>, add <em>Webhooks</em>, <em>Instagram</em>, and <em>WhatsApp</em> products.</li>
            <li>Paste the Callback URL &amp; Verify Token above and subscribe to <code>leadgen</code> and <code>messages</code>.</li>
            <li>Save your permanent System User Access Token and WhatsApp Phone Number ID above.</li>
          </ol>
        </section>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        showToast('Copied to clipboard');
      } catch {
        showToast('Copy failed — select text manually', 'info');
      }
    });
  });

  container.querySelector('#int-sim-meta').addEventListener('click', () => openSimulateMetaLeadModal(app));

  container.querySelector('#int-sim-wa').addEventListener('click', async () => {
    const targetLead = app.state.leads.find((l) => l.phone) || app.state.leads[0];
    if (!targetLead) return;
    try {
      await api('/api/webhooks/whatsapp', {
        method: 'POST',
        body: {
          object: 'whatsapp_business_account',
          entry: [
            {
              changes: [
                {
                  field: 'messages',
                  value: {
                    contacts: [{ wa_id: targetLead.phone.replace(/[^\d]/g, ''), profile: { name: targetLead.name } }],
                    messages: [
                      {
                        from: targetLead.phone.replace(/[^\d]/g, ''),
                        id: 'wamid.sim_' + Date.now(),
                        timestamp: String(Math.floor(Date.now() / 1000)),
                        type: 'text',
                        text: { body: 'Yes, I am interested! Can we talk at 6 PM today about available units?' },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      });
      await app.refreshBootstrap();
      renderIntegrations(container, app);
      showToast(`Simulated WhatsApp reply from ${targetLead.name}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#form-integrations').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = {
      agent: {
        name: fd.get('agentName'),
        whatsappNumber: fd.get('agentWa'),
        city: fd.get('agentCity'),
      },
      meta: {
        verifyToken: fd.get('verifyToken'),
        pageId: fd.get('pageId'),
        instagramAccountId: fd.get('instagramAccountId'),
        accessToken: fd.get('metaAccessToken') || undefined,
        appSecret: fd.get('metaAppSecret') || undefined,
        connectedFacebook: Boolean(fd.get('pageId') || fd.get('metaAccessToken')),
        connectedInstagram: Boolean(fd.get('instagramAccountId') || fd.get('metaAccessToken')),
      },
      whatsapp: {
        phoneNumberId: fd.get('waPhoneNumberId'),
        businessAccountId: fd.get('waBusinessId'),
        accessToken: fd.get('waAccessToken') || undefined,
        connected: Boolean(fd.get('waPhoneNumberId') && (fd.get('waAccessToken') || wa.hasAccessToken)),
      },
    };
    try {
      const data = await api('/api/integrations', { method: 'PUT', body });
      app.state.config = data.config;
      app.updateBadges();
      renderIntegrations(container, app);
      showToast('Integration settings saved locally');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#csv-import-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rows = parseCsv(text);
      if (rows.length === 0) {
        showToast('No valid rows found in CSV', 'error');
        return;
      }
      const res = await api('/api/import/csv', { method: 'POST', body: { rows } });
      await app.refreshBootstrap();
      app.updateBadges();
      showToast(`Imported ${res.imported} leads from CSV`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  });

  container.querySelector('#btn-reset-demo').addEventListener('click', async () => {
    if (!window.confirm('Reset all leads, reminders, and settings back to sample demo data?')) return;
    try {
      const data = await api('/api/reset-demo', { method: 'POST' });
      app.state = data;
      app.updateBadges();
      renderIntegrations(container, app);
      showToast('Demo data restored');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
