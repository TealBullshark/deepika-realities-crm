import { api, apiUrl, setAuthTokenProvider, esc, channelBadge, scorePill } from './api.js';
import { openNewLeadModal, openSimulateMetaLeadModal, showToast } from './components/modals.js';
import { openLeadDrawer } from './components/leadDrawer.js';
import { renderToday } from './views/today.js';
import { renderPipeline } from './views/pipeline.js';
import { renderInbox } from './views/inbox.js';
import { renderQuestionnaire } from './views/questionnaire.js';
import { renderReminders } from './views/reminders.js';
import { renderProperties } from './views/properties.js';
import { renderIntegrations } from './views/integrations.js';

const ROUTE_META = {
  today: { title: 'Today', subtitle: 'Prioritized follow-ups & Meta lead flow' },
  pipeline: { title: 'Leads Pipeline', subtitle: 'Drag & drop stages across Facebook, Instagram & WhatsApp' },
  inbox: { title: 'Unified Inbox', subtitle: 'WhatsApp, Instagram & Facebook conversations in one place' },
  reminders: { title: 'Reminders', subtitle: 'Never miss a callback, site visit, or follow-up' },
  questionnaire: { title: 'WhatsApp Questionnaire', subtitle: 'Auto-sort interested vs. cold buyers before calling' },
  properties: { title: 'Properties', subtitle: 'Active inventory with smart buyer matching' },
  integrations: { title: 'Meta & WhatsApp', subtitle: 'Connect Facebook Lead Ads, Instagram & WhatsApp Cloud API' },
};

const app = {
  route: 'today',
  authEnabled: false,
  firebaseAuth: null,
  currentUser: null,
  state: {
    stats: {},
    leads: [],
    reminders: [],
    properties: [],
    questionnaire: { questions: [], thresholds: { hot: 70, warm: 40 } },
    templates: [],
    config: {},
    webhookLogs: [],
  },
  pipelineFilter: { mode: 'kanban', source: 'all', tier: 'all', q: '' },
  activeDrawerLeadId: null,
  notifiedIds: new Set(),

  async init() {
    this.bindGlobalEvents();
    this.bindAuthenticatedDownloads();

    // Check if backend has Firebase Auth + Firestore enabled
    let fbInfo = { enabled: false };
    try {
      const res = await fetch(apiUrl('/api/firebase-config'));
      if (res.ok) fbInfo = await res.json();
    } catch {
      fbInfo = { enabled: false };
    }

    if (fbInfo.enabled && fbInfo.config) {
      await this.initFirebaseAuth(fbInfo.config);
      return;
    }

    await this.bootWorkspace();
  },

  async initFirebaseAuth(config) {
    // Normalize 127.0.0.1 to localhost before Firebase Auth signInWithPopup
    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === '127.0.0.1') {
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return;
    }

    this.authEnabled = true;
    const { initializeApp } = await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js');
    const { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } =
      await import('https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js');

    const fbApp = initializeApp(config);
    const auth = getAuth(fbApp);
    this.firebaseAuth = auth;

    setAuthTokenProvider(async () => {
      if (!auth.currentUser) return null;
      return await auth.currentUser.getIdToken();
    });

    const signOutBtn = document.getElementById('btn-sign-out');
    if (signOutBtn) {
      signOutBtn.hidden = false;
      signOutBtn.onclick = async () => {
        await signOut(auth);
        showToast('Signed out');
      };
    }

    let booted = false;
    onAuthStateChanged(auth, async (user) => {
      this.currentUser = user;
      if (user) {
        this.hideAuthScreen();
        if (!booted) {
          booted = true;
          await this.bootWorkspace();
        }
      } else {
        booted = false;
        this.showAuthScreen(auth, GoogleAuthProvider, signInWithPopup, standaloneUrl.toString());
      }
    });
  },

  showAuthScreen(auth, GoogleAuthProvider, signInWithPopup, openUrl) {
    let el = document.getElementById('auth-screen');
    if (!el) {
      el = document.createElement('div');
      el.id = 'auth-screen';
      el.className = 'auth-screen';
      document.body.appendChild(el);
    }
    const isEmbedded = window.self !== window.top;
    el.hidden = false;
    el.innerHTML = `
      <div class="auth-card">
        <div class="auth-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 10.5L12 3l9 7.5" />
            <path d="M5 9.5V20h14V9.5" />
            <path d="M9.5 20v-6h5v6" />
          </svg>
        </div>
        <h1 class="auth-title">Deepika Realities</h1>
        <p class="auth-sub">Sign in with Google to access your cloud-synced leads, WhatsApp questionnaire, reminders, and properties.</p>
        <button class="btn btn-primary auth-btn" id="btn-google-signin" type="button">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;" fill="currentColor"><path d="M21.8 10.2h-9.8v3.9h5.6c-.2 1.3-1 2.4-2.1 3.1v2.6h3.4c2-1.8 3.1-4.5 3.1-7.7 0-.6-.1-1.3-.2-1.9z"/><path d="M12 22c2.9 0 5.3-1 7-2.6l-3.4-2.6c-1 .7-2.2 1-3.6 1-2.8 0-5.1-1.9-5.9-4.4H2.6v2.7C4.3 19.6 7.9 22 12 22z"/><path d="M6.1 13.4c-.2-.6-.3-1.2-.3-1.9s.1-1.3.3-1.9V6.9H2.6C1.9 8.3 1.5 9.8 1.5 11.5s.4 3.2 1.1 4.6l3.5-2.7z"/><path d="M12 5.2c1.6 0 3 .5 4.1 1.6l3-3C17.3 2.1 14.9 1 12 1 7.9 1 4.3 3.4 2.6 6.9l3.5 2.7C6.9 7.1 9.2 5.2 12 5.2z"/></svg>
          <span>Sign in with Google</span>
        </button>
        <div id="auth-error" class="auth-error" hidden></div>
        ${isEmbedded ? `<a class="auth-open-link" href="${esc(openUrl)}" target="_blank" rel="noopener noreferrer">Open in Browser to Sign In ↗</a>` : ''}
      </div>
    `;
    const btn = el.querySelector('#btn-google-signin');
    const errBox = el.querySelector('#auth-error');
    btn.onclick = async () => {
      errBox.hidden = true;
      btn.disabled = true;
      try {
        await signInWithPopup(auth, new GoogleAuthProvider());
      } catch (err) {
        const code = err?.code || '';
        const needsLink = [
          'auth/popup-blocked',
          'auth/popup-closed-by-user',
          'auth/cancelled-popup-request',
          'auth/unauthorized-domain',
        ].includes(code);
        errBox.hidden = false;
        errBox.innerHTML = `${esc(err.message || 'Sign-in failed.')}${
          needsLink
            ? `<br><a class="auth-open-link" href="${esc(openUrl)}" target="_blank" rel="noopener noreferrer">Open in Browser to Sign In ↗</a>`
            : ''
        }`;
      } finally {
        btn.disabled = false;
      }
    };
  },

  hideAuthScreen() {
    const el = document.getElementById('auth-screen');
    if (el) el.hidden = true;
  },

  bindAuthenticatedDownloads() {
    document.addEventListener('click', async (e) => {
      if (!this.authEnabled) return;
      const a = e.target.closest('a[href^="/api/export/"], a[href^="/api/reminders/export/"]');
      if (!a) return;
      e.preventDefault();
      try {
        const token = this.firebaseAuth?.currentUser ? await this.firebaseAuth.currentUser.getIdToken() : null;
        const res = await fetch(apiUrl(a.getAttribute('href')), {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const tmp = document.createElement('a');
        tmp.href = url;
        tmp.download = a.getAttribute('download') || a.getAttribute('href').split('/').pop().split('?')[0];
        document.body.appendChild(tmp);
        tmp.click();
        setTimeout(() => { URL.revokeObjectURL(url); tmp.remove(); }, 400);
      } catch (err) {
        showToast(err.message || 'Could not export file', 'error');
      }
    });
  },

  async bootWorkspace() {
    try {
      await this.refreshBootstrap();
      const initialRoute = window.location.hash.replace('#', '');
      this.navigate(ROUTE_META[initialRoute] ? initialRoute : 'today');
      this.startReminderWatcher();
    } catch (err) {
      const canSignOut = this.authEnabled && this.firebaseAuth;
      document.getElementById('view-container').innerHTML = `
        <div class="card card-pad" style="max-width:480px;margin:60px auto;text-align:center;">
          <h3>${err.message && err.message.toLowerCase().includes('not authorized') ? 'Access Restricted' : 'Could not load CRM data'}</h3>
          <p class="muted">${esc(err.message)}</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:12px;">
            ${canSignOut ? `<button class="btn btn-primary" id="btn-error-signout" type="button">Switch Google Account</button>` : ''}
            <button class="btn ${canSignOut ? 'btn-ghost' : 'btn-primary'}" onclick="location.reload()">Retry</button>
          </div>
        </div>`;
      if (canSignOut) {
        const soBtn = document.getElementById('btn-error-signout');
        if (soBtn) {
          soBtn.onclick = async () => {
            const topBtn = document.getElementById('btn-sign-out');
            if (topBtn && topBtn.onclick) await topBtn.onclick();
            else location.reload();
          };
        }
      }
    }
  },

  async refreshBootstrap() {
    const data = await api('/api/bootstrap');
    this.state = data;
    this.updateBadges();
  },

  replaceLead(updatedLead, stats = null) {
    const idx = this.state.leads.findIndex((l) => l.id === updatedLead.id);
    if (idx >= 0) this.state.leads[idx] = updatedLead;
    else this.state.leads.unshift(updatedLead);
    if (stats) this.state.stats = stats;
    this.updateBadges();
  },

  async toggleReminder(remId, completed) {
    try {
      const data = await api(`/api/reminders/${encodeURIComponent(remId)}`, {
        method: 'PATCH',
        body: { completed },
      });
      const idx = this.state.reminders.findIndex((r) => r.id === remId);
      if (idx >= 0) this.state.reminders[idx] = data.reminder;
      this.state.stats = data.stats;
      this.updateBadges();
      this.render();
      showToast(completed ? 'Reminder completed' : 'Reminder reopened');
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async snoozeReminder(remId, hours) {
    try {
      const data = await api(`/api/reminders/${encodeURIComponent(remId)}`, {
        method: 'PATCH',
        body: { snoozeHours: hours },
      });
      const idx = this.state.reminders.findIndex((r) => r.id === remId);
      if (idx >= 0) this.state.reminders[idx] = data.reminder;
      this.state.stats = data.stats;
      this.updateBadges();
      this.render();
      showToast(`Snoozed reminder by ${hours}h`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  openLeadDrawer(leadId, tab = null) {
    openLeadDrawer(this, leadId, tab);
  },

  navigate(route) {
    if (!ROUTE_META[route]) route = 'today';
    this.route = route;
    window.location.hash = route;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });
    document.getElementById('topbar-title').textContent = ROUTE_META[route].title;
    document.querySelectorAll('#mobile-bottom-nav .bnav-item[data-broute]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.broute === route);
    });
    document.getElementById('topbar-subtitle').textContent = ROUTE_META[route].subtitle;
    this.closeMobileMenu();
    this.render();
  },

  render() {
    const container = document.getElementById('view-container');
    switch (this.route) {
      case 'today':
        renderToday(container, this);
        break;
      case 'pipeline':
        renderPipeline(container, this);
        break;
      case 'inbox':
        renderInbox(container, this);
        break;
      case 'questionnaire':
        renderQuestionnaire(container, this);
        break;
      case 'reminders':
        renderReminders(container, this);
        break;
      case 'properties':
        renderProperties(container, this);
        break;
      case 'integrations':
        renderIntegrations(container, this);
        break;
    }
  },

  updateBadges() {
    const s = this.state.stats || {};
    const dueTotal = (s.overdueCount || 0) + (s.dueTodayCount || 0);

    const setBadge = (id, val, hideZero = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = String(val || 0);
      if (hideZero) el.hidden = !val;
    };

    setBadge('badge-today', dueTotal, true);
    setBadge('badge-reminders', s.overdueCount || 0, true);
    setBadge('badge-leads', s.totalLeads || 0, false);
    setBadge('badge-inbox', s.unreadMessages || 0, true);
    setBadge('mbadge-today', dueTotal, true);
    setBadge('mbadge-inbox', s.unreadMessages || 0, true);
    setBadge('mbadge-reminders', s.overdueCount || 0, true);

    const notifDot = document.getElementById('notif-dot');
    if (notifDot) notifDot.hidden = (s.overdueCount || 0) === 0;

    // Channel status pills
    const meta = this.state.config?.meta || {};
    const wa = this.state.config?.whatsapp || {};
    const pills = document.querySelectorAll('#sidebar-channel-pills .ch-mini');
    pills.forEach((p) => {
      const ch = p.dataset.ch;
      if (ch === 'fb') p.classList.toggle('live', Boolean(meta.hasAccessToken));
      if (ch === 'ig') p.classList.toggle('live', Boolean(meta.hasAccessToken));
      if (ch === 'wa') p.classList.toggle('live', Boolean(wa.hasAccessToken && wa.phoneNumberId));
    });
    const dot = document.getElementById('meta-status-dot');
    if (dot) dot.classList.toggle('live', Boolean(meta.hasAccessToken && wa.hasAccessToken));

    // Agent footer
    const agent = this.state.config?.agent || {};
    const nameEl = document.getElementById('sidebar-agent-name');
    const cityEl = document.getElementById('sidebar-agent-city');
    const avEl = document.getElementById('sidebar-agent-avatar');
    if (nameEl && agent.name) nameEl.textContent = agent.name;
    if (cityEl && agent.city) cityEl.textContent = `${agent.city} · ${agent.currency || 'INR'}`;
    if (avEl && agent.name) {
      avEl.textContent = agent.name
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
    }
  },

  startReminderWatcher() {
    setInterval(() => {
      const now = Date.now();
      for (const r of this.state.reminders || []) {
        if (r.completed || this.notifiedIds.has(r.id)) continue;
        const dueMs = new Date(r.dueAt).getTime();
        if (dueMs <= now && dueMs >= now - 5 * 60 * 1000) {
          this.notifiedIds.add(r.id);
          showToast(`Reminder due: ${r.title}`, 'info');
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('Deepika Realities Reminder', { body: r.title });
          }
        }
      }
    }, 30000);
  },

  closeMobileMenu() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.remove('open');
  },

  bindGlobalEvents() {
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => this.navigate(btn.dataset.route));
    });
    document.querySelectorAll('#mobile-bottom-nav .bnav-item[data-broute]').forEach((btn) => {
      btn.addEventListener('click', () => this.navigate(btn.dataset.broute));
    });
    document.getElementById('bnav-more')?.addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });

    document.getElementById('btn-new-lead').addEventListener('click', () => openNewLeadModal(this));
    document.getElementById('btn-simulate-lead').addEventListener('click', () => openSimulateMetaLeadModal(this));
    document.getElementById('btn-notif-bell').addEventListener('click', () => this.navigate('reminders'));

    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebar-backdrop').classList.add('open');
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => this.closeMobileMenu());

    // Register PWA service worker on HTTP(S) origins (skip file:// and Capacitor local WebView)
    if (
      'serviceWorker' in navigator &&
      /^https?:$/.test(window.location.protocol) &&
      !window.Capacitor
    ) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      });
    }

    // Global live search
    const searchInput = document.getElementById('global-search');
    const resultsBox = document.getElementById('search-results');

    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q) {
        resultsBox.hidden = true;
        return;
      }
      const matches = (this.state.leads || [])
        .filter((l) =>
          `${l.name} ${l.phone} ${l.email} ${l.preferredLocation} ${l.campaign}`.toLowerCase().includes(q)
        )
        .slice(0, 7);

      resultsBox.hidden = false;
      resultsBox.innerHTML =
        matches.length === 0
          ? `<div class="muted" style="padding:10px 12px;font-size:12.5px;">No matching leads found.</div>`
          : matches
              .map(
                (l) => `
              <button class="search-result-item" data-sr-lead="${esc(l.id)}">
                <div style="min-width:0;">
                  <div style="font-weight:600;font-size:13px;">${esc(l.name)}</div>
                  <div class="muted mono" style="font-size:11px;">${esc(l.phone || l.preferredLocation || '')}</div>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                  ${channelBadge(l.source)}
                  ${scorePill(l.score)}
                </div>
              </button>
            `
              )
              .join('');

      resultsBox.querySelectorAll('[data-sr-lead]').forEach((item) => {
        item.addEventListener('click', () => {
          resultsBox.hidden = true;
          searchInput.value = '';
          this.openLeadDrawer(item.dataset.srLead);
        });
      });
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-box')) {
        resultsBox.hidden = true;
      }
    });

    // Keyboard shortcut: Escape closes drawer/modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('modal-backdrop').hidden = true;
        document.getElementById('drawer-backdrop').hidden = true;
        document.getElementById('lead-drawer').hidden = true;
        resultsBox.hidden = true;
      }
    });
  },
};

app.init();
