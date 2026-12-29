'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const {
  uid,
  loadStore,
  saveStore: localSaveStore,
  resetStore: localResetStore,
  sanitizeConfig,
  addWebhookLog,
} = require('./lib/store');
const fsStore = require('./lib/firestoreStore');
const {
  evaluateQuestionnaire,
  buildWhatsAppQuestionnaireText,
  matchPropertiesForLead,
} = require('./lib/scoring');
const {
  verifyMetaSignature,
  fetchMetaLeadDetails,
  sendWhatsAppMessage,
  parseMetaWebhookPayload,
} = require('./lib/meta');

const PORT = Number(process.env.PORT || 3456);
const PUBLIC_DIR = path.join(__dirname, 'public');
const ALLOWED_EMAILS = new Set(
  String(process.env.ALLOWED_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);
const SHARED_WORKSPACE_ID = String(process.env.SHARED_WORKSPACE_ID || '').trim();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(text),
    'Access-Control-Allow-Origin': '*',
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 15 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve(raw);
    });
    req.on('error', reject);
  });
}

function parseJsonSafe(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function normalizePhoneDigits(p) {
  return String(p || '').replace(/[^\d]/g, '').slice(-10);
}

function findLeadByPhone(store, phone) {
  const target = normalizePhoneDigits(phone);
  if (!target || target.length < 7) return null;
  return store.leads.find((l) => normalizePhoneDigits(l.phone) === target) || null;
}

function applyEvaluationToLead(store, lead, answers, { autoCreateReminder = true, logMessage = true } = {}) {
  const result = evaluateQuestionnaire(answers, store.questionnaire);
  lead.answers = { ...(lead.answers || {}), ...answers };
  lead.score = result.score;
  lead.tier = result.tier;

  // Move stage automatically unless already in advanced/closed deal stages
  const protectedStages = new Set(['site_visit', 'negotiation', 'closed_won']);
  if (result.disqualified) {
    lead.stage = 'not_interested';
  } else if (!protectedStages.has(lead.stage) || result.tier === 'not_interested') {
    lead.stage = result.suggestedStage;
  }

  if (result.extracted.budgetLabel) lead.budgetLabel = result.extracted.budgetLabel;
  if (result.extracted.budgetMaxLakhs) lead.budgetMaxLakhs = result.extracted.budgetMaxLakhs;
  if (result.extracted.location) lead.preferredLocation = result.extracted.location;
  if (result.extracted.propertyType) lead.propertyType = result.extracted.propertyType;
  if (result.extracted.timeline) lead.timeline = result.extracted.timeline;
  if (result.extracted.financing) lead.financing = result.extracted.financing;

  // Merge tags cleanly
  const cleanedTags = (lead.tags || []).filter(
    (t) => !['Awaiting Reply', 'Fresh Meta Lead', 'Hot Lead', 'Warm Nurture', 'Opted Out', 'Low Intent'].includes(t)
  );
  lead.tags = Array.from(new Set([...cleanedTags, ...result.tags]));

  // Best-matching property hint
  const matches = matchPropertiesForLead(lead, store.properties);
  if (matches.length > 0 && !lead.propertyInterestId) {
    lead.propertyInterestId = matches[0].id;
  }

  lead.lastContactAt = new Date().toISOString();

  if (logMessage && result.detailedAnswers.length > 0) {
    const answerSummary = result.detailedAnswers.map((a) => `${a.prompt}: ${a.value}`).join(' • ');
    lead.messages = lead.messages || [];
    lead.messages.push({
      id: uid('m'),
      channel: 'whatsapp',
      direction: 'in',
      text: `Questionnaire completed — ${answerSummary}`,
      createdAt: new Date().toISOString(),
    });
  }

  let createdReminder = null;
  if (autoCreateReminder && store.questionnaire.autoCreateReminder && result.autoReminderMinutes) {
    const dueAt = new Date(Date.now() + result.autoReminderMinutes * 60 * 1000).toISOString();
    createdReminder = {
      id: uid('rem'),
      leadId: lead.id,
      title:
        result.tier === 'hot'
          ? `Call Hot Lead ${lead.name} — share matching floor plans`
          : `Follow up with Warm Lead ${lead.name}`,
      type: result.tier === 'hot' ? 'call' : 'whatsapp',
      priority: result.tier === 'hot' ? 'high' : 'medium',
      dueAt,
      note: result.summary,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    store.reminders.unshift(createdReminder);
  }

  return { result, createdReminder };
}

function buildCsvExport(leads) {
  const headers = [
    'ID',
    'Name',
    'Phone',
    'Email',
    'Source',
    'Campaign',
    'Stage',
    'Interest Tier',
    'Score',
    'Budget',
    'Preferred Location',
    'Property Type',
    'Timeline',
    'Financing',
    'Tags',
    'Created At',
  ];
  const esc = (v) => {
    const s = String(v ?? '');
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const rows = [headers.map(esc).join(',')];
  for (const l of leads) {
    rows.push(
      [
        l.id,
        l.name,
        l.phone,
        l.email,
        l.source,
        l.campaign,
        l.stage,
        l.tier,
        l.score,
        l.budgetLabel,
        l.preferredLocation,
        l.propertyType,
        l.timeline,
        l.financing,
        (l.tags || []).join('; '),
        l.createdAt,
      ]
        .map(esc)
        .join(',')
    );
  }
  return rows.join('\n');
}

function computeStats(store) {
  const now = Date.now();
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const leads = store.leads;
  const openReminders = store.reminders.filter((r) => !r.completed);
  const overdueReminders = openReminders.filter((r) => new Date(r.dueAt).getTime() < now);
  const dueTodayReminders = openReminders.filter((r) => {
    const t = new Date(r.dueAt).getTime();
    return t >= now && t <= endOfToday.getTime();
  });

  const propMap = Object.fromEntries(store.properties.map((p) => [p.id, p]));
  let pipelineValueLakhs = 0;
  let closedValueLakhs = 0;

  const bySource = { facebook: 0, instagram: 0, whatsapp: 0, manual: 0 };
  const byTier = { hot: 0, warm: 0, pending: 0, not_interested: 0 };
  const byStage = {};

  for (const l of leads) {
    bySource[l.source] = (bySource[l.source] || 0) + 1;
    byTier[l.tier] = (byTier[l.tier] || 0) + 1;
    byStage[l.stage] = (byStage[l.stage] || 0) + 1;

    const estVal =
      (l.propertyInterestId && propMap[l.propertyInterestId]?.priceLakhs) ||
      (l.budgetMaxLakhs ? Math.round(l.budgetMaxLakhs * 0.85) : 0);

    if (l.stage === 'closed_won') {
      closedValueLakhs += estVal;
    } else if (l.stage !== 'not_interested') {
      pipelineValueLakhs += estVal;
    }
  }

  const newToday = leads.filter(
    (l) => new Date(l.createdAt).getTime() >= startOfToday.getTime()
  ).length;

  const unreadMessages = leads.reduce((sum, l) => sum + Number(l.unreadCount || 0), 0);

  return {
    totalLeads: leads.length,
    newToday,
    hotLeads: byTier.hot || 0,
    warmLeads: byTier.warm || 0,
    pendingQuestionnaire: byTier.pending || 0,
    notInterested: byTier.not_interested || 0,
    siteVisits: byStage.site_visit || 0,
    overdueCount: overdueReminders.length,
    dueTodayCount: dueTodayReminders.length,
    unreadMessages,
    pipelineValueLakhs,
    closedValueLakhs,
    bySource,
    byTier,
    byStage,
  };
}

function buildIcsForReminders(reminders, leadMap) {
  const formatIcsDate = (iso) =>
    new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Deepika Realities//Real Estate Follow-ups//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const r of reminders) {
    const lead = leadMap[r.leadId];
    const start = formatIcsDate(r.dueAt);
    const end = formatIcsDate(new Date(new Date(r.dueAt).getTime() + 30 * 60 * 1000).toISOString());
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${r.id}@deepika-realities.local`);
    lines.push(`DTSTAMP:${formatIcsDate(new Date().toISOString())}`);
    lines.push(`DTSTART:${start}`);
    lines.push(`DTEND:${end}`);
    lines.push(`SUMMARY:${(r.title || 'CRM Follow-up').replace(/[\r\n]/g, ' ')}`);
    lines.push(
      `DESCRIPTION:${[
        lead ? `Lead: ${lead.name} (${lead.phone})` : '',
        r.note || '',
      ]
        .filter(Boolean)
        .join('\\n')}`
    );
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

async function processIncomingWebhook(store, payload, defaultChannel) {
  const events = parseMetaWebhookPayload(payload);
  const results = [];

  for (const ev of events) {
    if (ev.kind === 'lead') {
      let leadData = { ...ev };
      // If a real Meta leadgen_id arrives without field_data and we have an access token, fetch from Graph API
      if (ev.leadgenId && !ev.phone && store.config.meta.accessToken) {
        const fetched = await fetchMetaLeadDetails(ev.leadgenId, store.config.meta.accessToken);
        if (fetched && Array.isArray(fetched.field_data)) {
          const map = {};
          for (const f of fetched.field_data) {
            map[String(f.name || '').toLowerCase()] = f.values?.[0] || '';
          }
          leadData.name = map.full_name || [map.first_name, map.last_name].filter(Boolean).join(' ') || leadData.name;
          leadData.phone = map.phone_number || map.phone || leadData.phone;
          leadData.email = map.email || leadData.email;
          leadData.campaign = fetched.campaign_name || leadData.campaign;
          leadData.adName = fetched.ad_name || leadData.adName;
        }
      }

      const existing = findLeadByPhone(store, leadData.phone);
      if (existing) {
        existing.unreadCount = (existing.unreadCount || 0) + 1;
        existing.lastContactAt = new Date().toISOString();
        existing.messages.push({
          id: uid('m'),
          channel: leadData.source || 'facebook',
          direction: 'in',
          text: `Re-submitted inquiry on ${leadData.campaign || 'Meta Ad'}.`,
          createdAt: new Date().toISOString(),
        });
        addWebhookLog(store, {
          source: leadData.source,
          kind: 'lead_duplicate',
          summary: `Matched existing lead ${existing.name} from ${leadData.source} ad`,
          status: 'processed',
        });
        results.push({ action: 'updated', leadId: existing.id, name: existing.name });
        continue;
      }

      const newLead = {
        id: uid('lead'),
        name: leadData.name || 'Meta Ad Lead',
        phone: leadData.phone || '+91 98450 ' + Math.floor(10000 + Math.random() * 89999),
        email: leadData.email || '',
        source: leadData.source || (defaultChannel === 'whatsapp' ? 'whatsapp' : 'facebook'),
        campaign: leadData.campaign || 'Meta Lead Ad',
        adName: leadData.adName || '',
        stage: store.questionnaire.autoSendOnMetaLead ? 'questionnaire_sent' : 'new',
        tier: 'pending',
        score: 0,
        budgetLabel: leadData.budgetLabel || '',
        budgetMaxLakhs: 0,
        propertyType: leadData.propertyType || '',
        preferredLocation: leadData.preferredLocation || '',
        timeline: '',
        financing: '',
        propertyInterestId: null,
        tags: ['Fresh Meta Lead'],
        unreadCount: 1,
        lastContactAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        answers: {},
        messages: [
          {
            id: uid('m'),
            channel: leadData.source || 'facebook',
            direction: 'in',
            text:
              leadData.note ||
              `Lead captured via ${leadData.source === 'instagram' ? 'Instagram Ad' : 'Facebook Lead Ad'}: ${leadData.campaign || 'Property Inquiry'}.`,
            createdAt: new Date().toISOString(),
          },
        ],
        notes: [],
      };

      // Auto-send WhatsApp questionnaire if enabled
      if (store.questionnaire.autoSendOnMetaLead && newLead.phone) {
        const qText = buildWhatsAppQuestionnaireText(newLead, store.questionnaire);
        try {
          const delivery = await sendWhatsAppMessage({
            to: newLead.phone,
            text: qText,
            config: store.config,
          });
          newLead.messages.push({
            id: uid('m'),
            channel: 'whatsapp',
            direction: 'out',
            deliveryMode: delivery.mode,
            providerMessageId: delivery.providerMessageId,
            text: qText,
            createdAt: new Date().toISOString(),
          });
          newLead.tags.push('Questionnaire Sent');
        } catch (err) {
          addWebhookLog(store, {
            source: 'whatsapp',
            kind: 'error',
            summary: `Auto-questionnaire send failed for ${newLead.name}: ${err.message}`,
            status: 'error',
          });
        }
      }

      // Create quick follow-up reminder so no Meta lead gets missed
      store.reminders.unshift({
        id: uid('rem'),
        leadId: newLead.id,
        title: `Check WhatsApp reply from ${newLead.name}`,
        type: 'whatsapp',
        priority: 'high',
        dueAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
        note: `Auto-created from ${newLead.source} campaign: ${newLead.campaign}`,
        completed: false,
        createdAt: new Date().toISOString(),
      });

      store.leads.unshift(newLead);
      addWebhookLog(store, {
        source: newLead.source,
        kind: 'lead',
        summary: `New ${newLead.source} lead: ${newLead.name} (${newLead.campaign})`,
        status: 'processed',
      });
      results.push({ action: 'created', leadId: newLead.id, name: newLead.name });
    } else if (ev.kind === 'message') {
      let lead = ev.fromPhone ? findLeadByPhone(store, ev.fromPhone) : null;
      if (!lead && ev.externalSenderId) {
        lead = store.leads.find((l) => l.externalSenderId === ev.externalSenderId) || null;
      }
      if (!lead) {
        lead = {
          id: uid('lead'),
          name: ev.senderName || 'New Contact',
          phone: ev.fromPhone ? `+${String(ev.fromPhone).replace(/[^\d]/g, '')}` : '',
          externalSenderId: ev.externalSenderId || '',
          email: '',
          source: ev.channel || defaultChannel || 'whatsapp',
          campaign:
            ev.channel === 'instagram'
              ? 'Instagram DM Inbound'
              : ev.channel === 'facebook'
                ? 'Facebook Messenger Inbound'
                : 'WhatsApp Inbound',
          adName: '',
          stage: 'new',
          tier: 'pending',
          score: 0,
          budgetLabel: '',
          budgetMaxLakhs: 0,
          propertyType: '',
          preferredLocation: '',
          timeline: '',
          financing: '',
          propertyInterestId: null,
          tags: ['Inbound DM'],
          unreadCount: 1,
          lastContactAt: ev.timestamp || new Date().toISOString(),
          createdAt: ev.timestamp || new Date().toISOString(),
          answers: {},
          messages: [],
          notes: [],
        };
        store.leads.unshift(lead);
      } else {
        lead.unreadCount = (lead.unreadCount || 0) + 1;
        lead.lastContactAt = ev.timestamp || new Date().toISOString();
      }

      lead.messages.push({
        id: uid('m'),
        channel: ev.channel || defaultChannel || 'whatsapp',
        direction: 'in',
        providerMessageId: ev.providerMessageId,
        text: ev.text || '[Interactive reply]',
        createdAt: ev.timestamp || new Date().toISOString(),
      });

      // Match quick reply option ID to questionnaire automatically if present
      if (ev.replyId) {
        for (const q of store.questionnaire.questions || []) {
          const hit = (q.options || []).find((o) => o.id === ev.replyId);
          if (hit) {
            applyEvaluationToLead(
              store,
              lead,
              { [q.id]: hit.id },
              { autoCreateReminder: false, logMessage: false }
            );
            break;
          }
        }
      }

      addWebhookLog(store, {
        source: ev.channel || 'whatsapp',
        kind: 'message',
        summary: `Incoming ${ev.channel} message from ${lead.name}: "${String(ev.text).slice(0, 60)}"`,
        status: 'processed',
      });
      results.push({ action: 'message_appended', leadId: lead.id, name: lead.name });
    }
  }

  return results;
}

async function handleApi(req, res, parsedUrl) {
  const method = req.method;
  const pathname = parsedUrl.pathname;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    return res.end();
  }

  // --- Public Firebase Web Client Config (no secrets) ---
  if (method === 'GET' && pathname === '/api/firebase-config') {
    return sendJson(res, 200, {
      enabled: fsStore.USE_FIRESTORE,
      config: fsStore.getFirebaseClientConfig(),
    });
  }

  // --- Public Daily Motivational Quote (cached globally when Firestore is active) ---
  const isQuoteReq = method === 'GET' && pathname === '/api/quote/daily';
  const isWebhookReq =
    (method === 'GET' || method === 'POST') &&
    (pathname === '/api/webhooks/meta' || pathname === '/api/webhooks/whatsapp');

  let store;
  let ownerId = null;
  let beforeSnapshot = null;

  const saveStore = async (data = store) => {
    if (fsStore.USE_FIRESTORE && ownerId) {
      await fsStore.persistWorkspaceDiff(ownerId, beforeSnapshot, data);
      beforeSnapshot = JSON.parse(JSON.stringify(data));
    } else if (!fsStore.USE_FIRESTORE) {
      localSaveStore(data);
    }
  };

  if (isQuoteReq) {
    if (fsStore.USE_FIRESTORE) {
      const existing = await fsStore.getGlobalDailyQuote();
      store = { dailyQuote: existing };
    } else {
      store = loadStore();
    }
  } else if (isWebhookReq) {
    if (fsStore.USE_FIRESTORE) {
      const routing = await fsStore.getWebhookRoutingOwner();
      if (!routing || !routing.ownerId) {
        return sendJson(res, 404, { error: 'No CRM workspace configured for webhooks yet. Sign in to the CRM first.' });
      }
      ownerId = routing.ownerId;
      store = await fsStore.loadWorkspace(ownerId);
      beforeSnapshot = JSON.parse(JSON.stringify(store));
    } else {
      store = loadStore();
    }
  } else if (fsStore.USE_FIRESTORE) {
    const decoded = await fsStore.verifyBearerToken(req);
    if (!decoded) {
      return sendJson(res, 401, { error: 'Authentication required. Please sign in with Google.' });
    }
    if (ALLOWED_EMAILS.size > 0) {
      const userEmail = String(decoded.email || '').trim().toLowerCase();
      if (!decoded.email_verified || !ALLOWED_EMAILS.has(userEmail)) {
        return sendJson(res, 403, {
          error: 'Access denied. This Google account is not authorized to access Deepika Realities CRM.',
          code: 'EMAIL_NOT_ALLOWED',
        });
      }
    }
    await fsStore.ensureUserProfile(decoded);
    ownerId = (SHARED_WORKSPACE_ID && ALLOWED_EMAILS.size > 0) ? SHARED_WORKSPACE_ID : decoded.uid;
    store = await fsStore.loadWorkspace(ownerId, decoded);
    beforeSnapshot = JSON.parse(JSON.stringify(store));
  } else {
    store = loadStore();
  }

  // --- Meta & WhatsApp Webhook Verification (GET) ---
  if (
    method === 'GET' &&
    (pathname === '/api/webhooks/meta' || pathname === '/api/webhooks/whatsapp')
  ) {
    const mode = parsedUrl.searchParams.get('hub.mode');
    const token = parsedUrl.searchParams.get('hub.verify_token');
    const challenge = parsedUrl.searchParams.get('hub.challenge');
    if (mode === 'subscribe' && token === store.config.meta.verifyToken) {
      return sendText(res, 200, challenge || 'OK');
    }
    return sendJson(res, 403, { error: 'Verification token mismatch' });
  }

  // --- Meta & WhatsApp Webhook Receiver (POST) ---
  if (
    method === 'POST' &&
    (pathname === '/api/webhooks/meta' || pathname === '/api/webhooks/whatsapp')
  ) {
    const raw = await readBody(req);
    const sigCheck = verifyMetaSignature(
      raw,
      req.headers['x-hub-signature-256'],
      store.config.meta.appSecret
    );
    if (!sigCheck.verified) {
      return sendJson(res, 403, { error: sigCheck.reason });
    }
    const payload = parseJsonSafe(raw);
    if (!payload) return sendJson(res, 400, { error: 'Invalid JSON payload' });

    const defaultChannel = pathname.endsWith('/whatsapp') ? 'whatsapp' : 'facebook';
    const results = await processIncomingWebhook(store, payload, defaultChannel);
    await saveStore(store);
    return sendJson(res, 200, { ok: true, processed: results.length, results });
  }

  // --- Bootstrap / Initial Full State ---
  if (method === 'GET' && pathname === '/api/bootstrap') {
    return sendJson(res, 200, {
      stats: computeStats(store),
      leads: store.leads,
      reminders: store.reminders,
      properties: store.properties,
      questionnaire: store.questionnaire,
      templates: store.templates,
      config: sanitizeConfig(store.config),
      webhookLogs: store.webhookLogs,
    });
  }

  // --- Daily Motivational Quote (sales & progress, cached daily) ---
  if (method === 'GET' && pathname === '/api/quote/daily') {
    const forceRefresh = parsedUrl.searchParams.get('refresh') === '1';
    const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    if (
      !forceRefresh &&
      store.dailyQuote &&
      store.dailyQuote.date === todayKey &&
      store.dailyQuote.text
    ) {
      return sendJson(res, 200, { quote: store.dailyQuote });
    }

    const FALLBACK_QUOTES = [
      { text: 'Every sale has five basic obstacles: no need, no money, no hurry, no desire, no trust.', author: 'Zig Ziglar' },
      { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
      { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
      { text: 'Don’t watch the clock; do what it does. Keep going.', author: 'Sam Levenson' },
      { text: 'Pretend that every single person you meet has a sign around their neck saying: Make me feel important.', author: 'Mary Kay Ash' },
      { text: 'The fortune is in the follow-up.', author: 'Jim Rohn' },
      { text: 'Strive not to be a success, but rather to be of value.', author: 'Albert Einstein' },
      { text: 'Progress is impossible without change, and those who cannot change their minds cannot change anything.', author: 'George Bernard Shaw' },
      { text: 'You don’t have to be great to start, but you have to start to be great.', author: 'Zig Ziglar' },
      { text: 'Real estate cannot be lost or stolen, nor can it be carried away. It is about the safest investment in the world.', author: 'Franklin D. Roosevelt' },
    ];
    const SALES_KEYWORDS = /sale|sell|success|progress|goal|persist|grow|action|effort|work|discipline|start|step|build|value|trust|client|dream|win|quit|achieve|better|habit|future|focus|learn|keep going|daily|opportunity|lead|service|believe|create/i;

    let chosen = null;

    // 1. Try zenquotes.io (today endpoint for daily, quotes pool for refresh/filtering)
    try {
      const zUrl = forceRefresh ? 'https://zenquotes.io/api/quotes' : 'https://zenquotes.io/api/today';
      const r = await fetch(zUrl, { signal: AbortSignal.timeout(4500) });
      if (r.ok) {
        const arr = await r.json();
        if (Array.isArray(arr) && arr.length > 0) {
          const filtered = arr.filter((x) => x && x.q && x.q.length <= 180 && SALES_KEYWORDS.test(x.q));
          const pool = filtered.length > 0 ? filtered : arr.filter((x) => x && x.q && x.q.length <= 180);
          const pick = pool.length > 0
            ? (forceRefresh ? pool[Math.floor(Math.random() * pool.length)] : pool[0])
            : arr[0];
          if (pick && pick.q) {
            chosen = {
              date: todayKey,
              text: String(pick.q).trim(),
              author: String(pick.a || 'Unknown').trim(),
              source: 'zenquotes.io',
              live: true,
              fetchedAt: new Date().toISOString(),
            };
          }
        }
      }
    } catch {
      // Try secondary API below
    }

    // 2. Fallback live API: dummyjson.com/quotes/random
    if (!chosen) {
      try {
        const r = await fetch('https://dummyjson.com/quotes/random', { signal: AbortSignal.timeout(4500) });
        if (r.ok) {
          const d = await r.json();
          if (d && d.quote) {
            chosen = {
              date: todayKey,
              text: String(d.quote).trim(),
              author: String(d.author || 'Unknown').trim(),
              source: 'dummyjson.com',
              live: true,
              fetchedAt: new Date().toISOString(),
            };
          }
        }
      } catch {
        // Use curated fallback below
      }
    }

    // 3. Offline curated sales & progress fallback
    if (!chosen) {
      const idx = forceRefresh
        ? Math.floor(Math.random() * FALLBACK_QUOTES.length)
        : Math.floor(Date.now() / 86400000) % FALLBACK_QUOTES.length;
      const fb = FALLBACK_QUOTES[idx];
      chosen = {
        date: todayKey,
        text: fb.text,
        author: fb.author,
        source: 'curated',
        live: false,
        fetchedAt: new Date().toISOString(),
      };
    }

    store.dailyQuote = chosen;
    if (fsStore.USE_FIRESTORE && isQuoteReq) {
      await fsStore.saveGlobalDailyQuote(chosen);
    } else {
      await saveStore(store);
    }
    return sendJson(res, 200, { quote: chosen });
  }

  // --- Leads CRUD ---
  if (method === 'GET' && pathname === '/api/leads') {
    return sendJson(res, 200, { leads: store.leads, stats: computeStats(store) });
  }

  if (method === 'POST' && pathname === '/api/leads') {
    const body = parseJsonSafe(await readBody(req));
    if (!body || !body.name) return sendJson(res, 400, { error: 'Lead name is required' });

    const lead = {
      id: uid('lead'),
      name: String(body.name).trim(),
      phone: String(body.phone || '').trim(),
      email: String(body.email || '').trim(),
      source: body.source || 'facebook',
      campaign: String(body.campaign || 'Direct Inquiry').trim(),
      adName: String(body.adName || '').trim(),
      stage: body.stage || 'new',
      tier: body.tier || 'pending',
      score: Number(body.score || 0),
      budgetLabel: String(body.budgetLabel || '').trim(),
      budgetMaxLakhs: Number(body.budgetMaxLakhs || 0),
      propertyType: String(body.propertyType || '').trim(),
      preferredLocation: String(body.preferredLocation || '').trim(),
      timeline: String(body.timeline || '').trim(),
      financing: String(body.financing || '').trim(),
      propertyInterestId: body.propertyInterestId || null,
      tags: Array.isArray(body.tags) ? body.tags : ['New Lead'],
      unreadCount: 0,
      lastContactAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      answers: body.answers || {},
      messages: [
        {
          id: uid('m'),
          channel: body.source || 'manual',
          direction: 'in',
          text: body.initialNote || `Lead added manually from ${body.source || 'direct inquiry'}.`,
          createdAt: new Date().toISOString(),
        },
      ],
      notes: [],
    };

    if (body.initialNote) {
      lead.notes.push({
        id: uid('n'),
        text: String(body.initialNote).trim(),
        createdAt: new Date().toISOString(),
      });
    }

    if (body.answers && Object.keys(body.answers).length > 0) {
      applyEvaluationToLead(store, lead, body.answers, {
        autoCreateReminder: Boolean(body.autoCreateReminder),
        logMessage: true,
      });
    } else if (body.createFollowUp !== false) {
      store.reminders.unshift({
        id: uid('rem'),
        leadId: lead.id,
        title: `Initial WhatsApp outreach to ${lead.name}`,
        type: 'whatsapp',
        priority: 'high',
        dueAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
        note: `Send buyer questionnaire to qualify ${lead.name}.`,
        completed: false,
        createdAt: new Date().toISOString(),
      });
    }

    store.leads.unshift(lead);
    await saveStore(store);
    return sendJson(res, 201, { lead, stats: computeStats(store) });
  }

  // Lead detail / patch / delete / sub-actions
  const leadMatch = pathname.match(/^\/api\/leads\/([^/]+)(?:\/(.+))?$/);
  if (leadMatch) {
    const leadId = decodeURIComponent(leadMatch[1]);
    const subAction = leadMatch[2] || '';
    const lead = store.leads.find((l) => l.id === leadId);

    if (subAction === '' && method === 'GET') {
      if (!lead) return sendJson(res, 404, { error: 'Lead not found' });
      return sendJson(res, 200, {
        lead,
        matchedProperties: matchPropertiesForLead(lead, store.properties),
        reminders: store.reminders.filter((r) => r.leadId === lead.id),
      });
    }

    if (!lead) return sendJson(res, 404, { error: 'Lead not found' });

    if (subAction === '' && method === 'PATCH') {
      const body = parseJsonSafe(await readBody(req));
      if (!body) return sendJson(res, 400, { error: 'Invalid JSON' });
      const allowed = [
        'name',
        'phone',
        'email',
        'source',
        'campaign',
        'adName',
        'stage',
        'tier',
        'score',
        'budgetLabel',
        'budgetMaxLakhs',
        'propertyType',
        'preferredLocation',
        'timeline',
        'financing',
        'propertyInterestId',
        'tags',
        'unreadCount',
      ];
      for (const k of allowed) {
        if (body[k] !== undefined) lead[k] = body[k];
      }
      if (body.stage === 'not_interested' && lead.tier !== 'not_interested') {
        lead.tier = 'not_interested';
      }
      await saveStore(store);
      return sendJson(res, 200, { lead, stats: computeStats(store) });
    }

    if (subAction === '' && method === 'DELETE') {
      store.leads = store.leads.filter((l) => l.id !== leadId);
      store.reminders = store.reminders.filter((r) => r.leadId !== leadId);
      await saveStore(store);
      return sendJson(res, 200, { ok: true, stats: computeStats(store) });
    }

    if (subAction === 'messages' && method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      if (!body || !body.text) return sendJson(res, 400, { error: 'Message text is required' });
      const channel = body.channel || 'whatsapp';
      const direction = body.direction === 'in' ? 'in' : 'out';

      let deliveryMode = 'local';
      let providerMessageId = null;
      if (direction === 'out' && channel === 'whatsapp') {
        try {
          const delivery = await sendWhatsAppMessage({
            to: lead.phone,
            text: body.text,
            buttons: body.buttons,
            config: store.config,
          });
          deliveryMode = delivery.mode;
          providerMessageId = delivery.providerMessageId;
        } catch (err) {
          return sendJson(res, 502, { error: err.message });
        }
      }

      const msg = {
        id: uid('m'),
        channel,
        direction,
        deliveryMode,
        providerMessageId,
        text: String(body.text).trim(),
        createdAt: new Date().toISOString(),
      };
      lead.messages = lead.messages || [];
      lead.messages.push(msg);
      lead.lastContactAt = msg.createdAt;
      if (direction === 'out') {
        lead.unreadCount = 0;
      } else {
        lead.unreadCount = (lead.unreadCount || 0) + 1;
      }
      await saveStore(store);
      return sendJson(res, 201, { message: msg, lead, stats: computeStats(store) });
    }

    if (subAction === 'notes' && method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      if (!body || !body.text) return sendJson(res, 400, { error: 'Note text is required' });
      const note = {
        id: uid('n'),
        text: String(body.text).trim(),
        createdAt: new Date().toISOString(),
      };
      lead.notes = lead.notes || [];
      lead.notes.unshift(note);
      await saveStore(store);
      return sendJson(res, 201, { note, lead });
    }

    if (subAction === 'send-questionnaire' && method === 'POST') {
      const qText = buildWhatsAppQuestionnaireText(lead, store.questionnaire);
      let delivery = { mode: 'simulated', providerMessageId: uid('sim') };
      try {
        delivery = await sendWhatsAppMessage({
          to: lead.phone,
          text: qText,
          config: store.config,
        });
      } catch (err) {
        return sendJson(res, 502, { error: err.message });
      }
      const msg = {
        id: uid('m'),
        channel: 'whatsapp',
        direction: 'out',
        deliveryMode: delivery.mode,
        providerMessageId: delivery.providerMessageId,
        text: qText,
        createdAt: new Date().toISOString(),
      };
      lead.messages.push(msg);
      lead.lastContactAt = msg.createdAt;
      lead.unreadCount = 0;
      if (lead.stage === 'new') lead.stage = 'questionnaire_sent';
      if (!lead.tags.includes('Questionnaire Sent')) lead.tags.push('Questionnaire Sent');

      const cleanPhone = String(lead.phone || '').replace(/[^\d]/g, '');
      const waLink = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(qText)}`
        : '';
      await saveStore(store);
      return sendJson(res, 200, { message: msg, lead, waLink, deliveryMode: delivery.mode, stats: computeStats(store) });
    }

    if (subAction === 'questionnaire' && method === 'POST') {
      const body = parseJsonSafe(await readBody(req));
      if (!body || !body.answers) return sendJson(res, 400, { error: 'Answers object required' });
      const { result, createdReminder } = applyEvaluationToLead(store, lead, body.answers, {
        autoCreateReminder: body.autoCreateReminder !== false,
        logMessage: body.logMessage !== false,
      });
      await saveStore(store);
      return sendJson(res, 200, {
        lead,
        evaluation: result,
        createdReminder,
        matchedProperties: matchPropertiesForLead(lead, store.properties),
        stats: computeStats(store),
      });
    }
  }

  // --- Questionnaire Config ---
  if (method === 'GET' && pathname === '/api/questionnaire') {
    return sendJson(res, 200, { questionnaire: store.questionnaire });
  }

  if (method === 'PUT' && pathname === '/api/questionnaire') {
    const body = parseJsonSafe(await readBody(req));
    if (!body || !Array.isArray(body.questions)) {
      return sendJson(res, 400, { error: 'Valid questionnaire with questions array required' });
    }
    store.questionnaire = {
      ...store.questionnaire,
      ...body,
    };
    await saveStore(store);
    return sendJson(res, 200, { questionnaire: store.questionnaire });
  }

  // --- Reminders CRUD ---
  if (method === 'GET' && pathname === '/api/reminders') {
    return sendJson(res, 200, { reminders: store.reminders, stats: computeStats(store) });
  }

  if (method === 'POST' && pathname === '/api/reminders') {
    const body = parseJsonSafe(await readBody(req));
    if (!body || !body.title || !body.dueAt) {
      return sendJson(res, 400, { error: 'Title and dueAt are required' });
    }
    const rem = {
      id: uid('rem'),
      leadId: body.leadId || null,
      title: String(body.title).trim(),
      type: body.type || 'call',
      priority: body.priority || 'medium',
      dueAt: new Date(body.dueAt).toISOString(),
      note: String(body.note || '').trim(),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    store.reminders.unshift(rem);
    await saveStore(store);
    return sendJson(res, 201, { reminder: rem, stats: computeStats(store) });
  }

  const remMatch = pathname.match(/^\/api\/reminders\/([^/]+)$/);
  if (remMatch) {
    const remId = decodeURIComponent(remMatch[1]);
    const rem = store.reminders.find((r) => r.id === remId);
    if (!rem) return sendJson(res, 404, { error: 'Reminder not found' });

    if (method === 'PATCH') {
      const body = parseJsonSafe(await readBody(req));
      if (!body) return sendJson(res, 400, { error: 'Invalid JSON' });
      if (body.completed !== undefined) rem.completed = Boolean(body.completed);
      if (body.title !== undefined) rem.title = String(body.title).trim();
      if (body.note !== undefined) rem.note = String(body.note).trim();
      if (body.priority !== undefined) rem.priority = body.priority;
      if (body.type !== undefined) rem.type = body.type;
      if (body.dueAt !== undefined) rem.dueAt = new Date(body.dueAt).toISOString();
      if (body.snoozeHours) {
        const base = Math.max(Date.now(), new Date(rem.dueAt).getTime());
        rem.dueAt = new Date(base + Number(body.snoozeHours) * 3600 * 1000).toISOString();
      }
      await saveStore(store);
      return sendJson(res, 200, { reminder: rem, stats: computeStats(store) });
    }

    if (method === 'DELETE') {
      store.reminders = store.reminders.filter((r) => r.id !== remId);
      await saveStore(store);
      return sendJson(res, 200, { ok: true, stats: computeStats(store) });
    }
  }

  // --- ICS Calendar Export ---
  if (method === 'GET' && pathname === '/api/reminders/export/ics') {
    const onlyId = parsedUrl.searchParams.get('id');
    const leadMap = Object.fromEntries(store.leads.map((l) => [l.id, l]));
    const items = onlyId
      ? store.reminders.filter((r) => r.id === onlyId)
      : store.reminders.filter((r) => !r.completed);
    const ics = buildIcsForReminders(items, leadMap);
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="deepika-realities-reminders.ics"',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(ics);
  }

  // --- Properties CRUD ---
  if (method === 'GET' && pathname === '/api/properties') {
    return sendJson(res, 200, { properties: store.properties });
  }

  if (method === 'POST' && pathname === '/api/properties') {
    const body = parseJsonSafe(await readBody(req));
    if (!body || !body.title) return sendJson(res, 400, { error: 'Property title required' });
    const priceLakhs = Number(body.priceLakhs || 100);
    const priceDisplay =
      body.priceDisplay ||
      (priceLakhs >= 100 ? `₹${(priceLakhs / 100).toFixed(2)} Cr` : `₹${priceLakhs} L`);
    const prop = {
      id: uid('prop'),
      title: String(body.title).trim(),
      type: body.type || '3 BHK Apartment',
      config: body.config || '3 BHK',
      location: body.location || 'Whitefield',
      zone: body.zone || 'East',
      priceLakhs,
      priceDisplay,
      areaSqft: body.areaSqft || '1,800 sq.ft',
      reraId: body.reraId || 'Pending RERA ID',
      status: body.status || 'Available',
      unitsLeft: Number(body.unitsLeft || 1),
      possession: body.possession || 'Ready to Move',
      image:
        (Array.isArray(body.images) && body.images[0]) ||
        body.image ||
        '/images/apartment.jpg',
      images:
        Array.isArray(body.images) && body.images.length > 0
          ? body.images.filter((s) => typeof s === 'string' && s.trim()).slice(0, 8)
          : [body.image || '/images/apartment.jpg'],
      highlights: Array.isArray(body.highlights)
        ? body.highlights
        : String(body.highlights || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      brochureUrl: body.brochureUrl || '',
    };
    store.properties.unshift(prop);
    await saveStore(store);
    return sendJson(res, 201, { property: prop });
  }

  const propMatch = pathname.match(/^\/api\/properties\/([^/]+)$/);
  if (propMatch && method === 'DELETE') {
    const propId = decodeURIComponent(propMatch[1]);
    store.properties = store.properties.filter((p) => p.id !== propId);
    await saveStore(store);
    return sendJson(res, 200, { ok: true });
  }

  // --- Integration Settings ---
  if (method === 'GET' && pathname === '/api/integrations') {
    return sendJson(res, 200, {
      config: sanitizeConfig(store.config),
      webhookLogs: store.webhookLogs,
    });
  }

  if (method === 'PUT' && pathname === '/api/integrations') {
    const body = parseJsonSafe(await readBody(req));
    if (!body) return sendJson(res, 400, { error: 'Invalid JSON' });
    if (body.agent) {
      store.config.agent = { ...store.config.agent, ...body.agent };
    }
    if (body.meta) {
      const m = body.meta;
      if (m.verifyToken !== undefined) store.config.meta.verifyToken = String(m.verifyToken).trim();
      if (m.pageId !== undefined) store.config.meta.pageId = String(m.pageId).trim();
      if (m.instagramAccountId !== undefined)
        store.config.meta.instagramAccountId = String(m.instagramAccountId).trim();
      if (m.accessToken) store.config.meta.accessToken = String(m.accessToken).trim();
      if (m.appSecret) store.config.meta.appSecret = String(m.appSecret).trim();
      if (m.connectedFacebook !== undefined)
        store.config.meta.connectedFacebook = Boolean(m.connectedFacebook);
      if (m.connectedInstagram !== undefined)
        store.config.meta.connectedInstagram = Boolean(m.connectedInstagram);
    }
    if (body.whatsapp) {
      const w = body.whatsapp;
      if (w.phoneNumberId !== undefined)
        store.config.whatsapp.phoneNumberId = String(w.phoneNumberId).trim();
      if (w.businessAccountId !== undefined)
        store.config.whatsapp.businessAccountId = String(w.businessAccountId).trim();
      if (w.defaultTemplate !== undefined)
        store.config.whatsapp.defaultTemplate = String(w.defaultTemplate).trim();
      if (w.accessToken) store.config.whatsapp.accessToken = String(w.accessToken).trim();
      if (w.connected !== undefined) store.config.whatsapp.connected = Boolean(w.connected);
    }
    await saveStore(store);
    return sendJson(res, 200, { config: sanitizeConfig(store.config) });
  }

  // --- CSV Export & Import ---
  if (method === 'GET' && pathname === '/api/export/csv') {
    const csv = buildCsvExport(store.leads);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="deepika-realities-leads.csv"',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(csv);
  }

  if (method === 'GET' && pathname === '/api/export/json') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="deepika-realities-backup.json"',
      'Access-Control-Allow-Origin': '*',
    });
    return res.end(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          leads: store.leads,
          reminders: store.reminders,
          properties: store.properties,
          questionnaire: store.questionnaire,
          templates: store.templates,
        },
        null,
        2
      )
    );
  }

  if (method === 'POST' && pathname === '/api/import/csv') {
    const body = parseJsonSafe(await readBody(req));
    if (!body || !Array.isArray(body.rows)) {
      return sendJson(res, 400, { error: 'Expected { rows: [...] }' });
    }
    let imported = 0;
    for (const row of body.rows) {
      if (!row || (!row.name && !row.phone)) continue;
      const lead = {
        id: uid('lead'),
        name: String(row.name || 'Imported Lead').trim(),
        phone: String(row.phone || '').trim(),
        email: String(row.email || '').trim(),
        source: ['facebook', 'instagram', 'whatsapp'].includes(String(row.source || '').toLowerCase())
          ? String(row.source).toLowerCase()
          : 'facebook',
        campaign: String(row.campaign || 'CSV Import').trim(),
        adName: '',
        stage: 'new',
        tier: 'pending',
        score: 0,
        budgetLabel: String(row.budget || '').trim(),
        budgetMaxLakhs: 0,
        propertyType: String(row.propertyType || '').trim(),
        preferredLocation: String(row.location || '').trim(),
        timeline: String(row.timeline || '').trim(),
        financing: '',
        propertyInterestId: null,
        tags: ['CSV Import'],
        unreadCount: 0,
        lastContactAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        answers: {},
        messages: [
          {
            id: uid('m'),
            channel: 'manual',
            direction: 'in',
            text: `Imported from CSV (${row.campaign || 'Lead sheet'}).`,
            createdAt: new Date().toISOString(),
          },
        ],
        notes: [],
      };
      store.leads.unshift(lead);
      imported++;
    }
    await saveStore(store);
    return sendJson(res, 200, { imported, stats: computeStats(store) });
  }

  // --- Demo Reset ---
  if (method === 'POST' && pathname === '/api/reset-demo') {
    const fresh = fsStore.USE_FIRESTORE && ownerId
      ? await fsStore.resetWorkspaceInFirestore(ownerId)
      : localResetStore();
    return sendJson(res, 200, {
      ok: true,
      stats: computeStats(fresh),
      leads: fresh.leads,
      reminders: fresh.reminders,
      properties: fresh.properties,
      questionnaire: fresh.questionnaire,
      templates: fresh.templates,
      config: sanitizeConfig(fresh.config),
      webhookLogs: fresh.webhookLogs,
    });
  }

  return sendJson(res, 404, { error: 'API route not found' });
}

function serveStatic(req, res, parsedUrl) {
  let relPath = decodeURIComponent(parsedUrl.pathname);
  if (relPath === '/') relPath = '/index.html';

  const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
  if (!safePath.startsWith(PUBLIC_DIR)) {
    return sendText(res, 403, 'Forbidden');
  }

  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // SPA fallback to index.html for unknown non-file routes
      const fallback = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(fallback, (fbErr, data) => {
        if (fbErr) return sendText(res, 404, 'Not found');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(data);
      });
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': ext === '.jpg' || ext === '.png' ? 'public, max-age=86400' : 'no-cache',
    });
    fs.createReadStream(safePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (parsedUrl.pathname.startsWith('/api/')) {
      return await handleApi(req, res, parsedUrl);
    }
    return serveStatic(req, res, parsedUrl);
  } catch (err) {
    console.error('[Server Error]', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

if (fsStore.USE_FIRESTORE) {
  fsStore.initAdmin();
} else {
  loadStore();
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Deepika Realities CRM running on http://localhost:${PORT} (storage: ${fsStore.USE_FIRESTORE ? 'Firestore + Firebase Auth' : 'local JSON'})`);
});
