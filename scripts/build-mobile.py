#!/usr/bin/env python3
"""Builds the offline-ready mobile web bundle (mobile-www/index.html)
and refreshes the standalone HTML artifact with all mobile UX & PWA updates."""
import base64, io, json, re, shutil
from pathlib import Path
from PIL import Image

ROOT = Path('/home/antigravity/real-estate-crm')
ART_FILE = Path('/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/6220ae43-e0bc-4152-9d8a-939661166391/deepika-realities.html')
MOBILE_WWW = ROOT / 'mobile-www'
MOBILE_WWW.mkdir(parents=True, exist_ok=True)

# 1. Compress property images to crisp JPEG data URIs
img_map = {}
for jpg in sorted((ROOT / 'public/images').glob('*.jpg')):
    with Image.open(jpg) as im:
        im = im.convert('RGB')
        im.thumbnail((720, 480), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format='JPEG', quality=72, optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode('ascii')
        img_map[f'/images/{jpg.name}'] = f'data:image/jpeg;base64,{b64}'

# 2. Load seed store & embed property images
store_data = json.loads((ROOT / 'data/store.json').read_text('utf-8'))
for p in store_data.get('properties', []):
    if p.get('image') in img_map:
        p['image'] = img_map[p['image']]

css = (ROOT / 'public/css/styles.css').read_text('utf-8')
html = (ROOT / 'public/index.html').read_text('utf-8')

def wrap_module(code: str, mod_name: str, exports_list: list[str], imports_code: str = '') -> str:
    code = re.sub(r'^\s*import\s+[\s\S]*?from\s+[\'"][^\'"]+[\'"];\s*', '', code, flags=re.MULTILINE)
    code = re.sub(r'\bexport\s+(async\s+)?function\s+', r'\1function ', code)
    code = re.sub(r'\bexport\s+(const|let|var)\s+', r'\1 ', code)
    for k, v in img_map.items():
        code = code.replace(k, v)
    ret = ', '.join(exports_list)
    return f"__MODS[{json.dumps(mod_name)}] = (function() {{\n{imports_code}\n{code}\nreturn {{ {ret} }};\n}})();\n"

js_dir = ROOT / 'public/js'
parts = ["const __MODS = {};\n"]
parts.append(wrap_module((js_dir / 'api.js').read_text('utf-8'), 'api',
    ['STAGES','STAGE_MAP','TIER_LABEL','CHANNELS','esc','formatINRFromLakhs','relativeTime','formatDateTime','toLocalDatetimeInput','channelBadge','tierBadge','scorePill','buildWaLink','setAuthTokenProvider','apiUrl','api','parseCsv']))
parts.append(wrap_module((js_dir / 'components/modals.js').read_text('utf-8'), 'modals',
    ['showToast','closeModal','openModal','openNewLeadModal','openNewReminderModal','openNewPropertyModal','openPhotoGalleryModal','openSimulateMetaLeadModal'],
    "const { api, esc, toLocalDatetimeInput, STAGES } = __MODS.api;"))
parts.append(wrap_module((js_dir / 'components/leadDrawer.js').read_text('utf-8'), 'leadDrawer',
    ['closeLeadDrawer','openLeadDrawer'],
    "const { api, esc, STAGES, channelBadge, tierBadge, scorePill, relativeTime, formatDateTime, buildWaLink } = __MODS.api;\nconst { showToast, openNewReminderModal } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/today.js').read_text('utf-8'), 'today',
    ['renderToday'],
    "const { api, esc, formatINRFromLakhs, relativeTime, formatDateTime, channelBadge, tierBadge, scorePill, buildWaLink } = __MODS.api;\nconst { openNewReminderModal, openSimulateMetaLeadModal } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/pipeline.js').read_text('utf-8'), 'pipeline',
    ['renderPipeline'],
    "const { api, esc, STAGES, STAGE_MAP, channelBadge, tierBadge, scorePill, relativeTime } = __MODS.api;\nconst { showToast } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/inbox.js').read_text('utf-8'), 'inbox',
    ['renderInbox'],
    "const { api, esc, channelBadge, tierBadge, scorePill, relativeTime, formatDateTime, buildWaLink, STAGE_MAP } = __MODS.api;\nconst { showToast, openNewReminderModal } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/questionnaire.js').read_text('utf-8'), 'questionnaire',
    ['renderQuestionnaire'],
    "const { api, esc, tierBadge, scorePill } = __MODS.api;\nconst { showToast } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/reminders.js').read_text('utf-8'), 'reminders',
    ['renderReminders'],
    "const { api, esc, formatDateTime, channelBadge, tierBadge, buildWaLink } = __MODS.api;\nconst { openNewReminderModal, showToast } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/properties.js').read_text('utf-8'), 'properties',
    ['renderProperties'],
    "const { api, esc } = __MODS.api;\nconst { openNewPropertyModal, openPhotoGalleryModal, showToast } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'views/integrations.js').read_text('utf-8'), 'integrations',
    ['renderIntegrations'],
    "const { api, esc, formatDateTime, parseCsv, CHANNELS } = __MODS.api;\nconst { showToast, openSimulateMetaLeadModal } = __MODS.modals;"))
parts.append(wrap_module((js_dir / 'app.js').read_text('utf-8'), 'app',
    ['app'],
    """const { api, apiUrl, setAuthTokenProvider, esc, channelBadge, scorePill } = __MODS.api;
const { openNewLeadModal, openSimulateMetaLeadModal, showToast } = __MODS.modals;
const { openLeadDrawer } = __MODS.leadDrawer;
const { renderToday } = __MODS.today;
const { renderPipeline } = __MODS.pipeline;
const { renderInbox } = __MODS.inbox;
const { renderQuestionnaire } = __MODS.questionnaire;
const { renderReminders } = __MODS.reminders;
const { renderProperties } = __MODS.properties;
const { renderIntegrations } = __MODS.integrations;"""))

# Plain JS shim template (using __SEED__ / __IMGS__ tokens instead of f-string to prevent brace escaping bugs!)
shim = r"""
(function() {
  const STORAGE_KEY = 'deepika_realities_mobile_v1';
  const SEED = __SEED__;
  const IMG_FALLBACKS = __IMGS__;

  function uid(prefix='id') { return prefix + '_' + Math.random().toString(36).slice(2, 10); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.config && parsed.config.agent && parsed.config.agent.name === 'Arjun Kapoor') {
          parsed.config.agent.name = 'Deepika';
          save(parsed);
        }
        return parsed;
      }
    } catch {}
    const fresh = clone(SEED);
    save(fresh);
    return fresh;
  }
  function save(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch {}
  }

  function sanitizeConfig(cfg) {
    const mask = (s) => !s ? '' : s.length <= 6 ? '••••••' : '••••••••' + s.slice(-4);
    return {
      agent: { ...cfg.agent },
      meta: {
        verifyToken: cfg.meta.verifyToken,
        pageId: cfg.meta.pageId,
        instagramAccountId: cfg.meta.instagramAccountId,
        connectedFacebook: Boolean(cfg.meta.connectedFacebook),
        connectedInstagram: Boolean(cfg.meta.connectedInstagram),
        hasAccessToken: Boolean(cfg.meta.accessToken),
        accessTokenMasked: mask(cfg.meta.accessToken),
        hasAppSecret: Boolean(cfg.meta.appSecret),
        appSecretMasked: mask(cfg.meta.appSecret),
      },
      whatsapp: {
        phoneNumberId: cfg.whatsapp.phoneNumberId,
        businessAccountId: cfg.whatsapp.businessAccountId,
        connected: Boolean(cfg.whatsapp.connected),
        defaultTemplate: cfg.whatsapp.defaultTemplate,
        hasAccessToken: Boolean(cfg.whatsapp.accessToken),
        accessTokenMasked: mask(cfg.whatsapp.accessToken),
      }
    };
  }

  function computeStats(st) {
    const now = Date.now();
    const endToday = new Date(); endToday.setHours(23,59,59,999);
    const startToday = new Date(); startToday.setHours(0,0,0,0);
    const openR = st.reminders.filter(r => !r.completed);
    const overdue = openR.filter(r => new Date(r.dueAt).getTime() < now);
    const dueToday = openR.filter(r => { const t = new Date(r.dueAt).getTime(); return t >= now && t <= endToday.getTime(); });
    const propMap = Object.fromEntries(st.properties.map(p => [p.id, p]));
    let pipelineValueLakhs = 0, closedValueLakhs = 0;
    const bySource = { facebook:0, instagram:0, whatsapp:0, manual:0 };
    const byTier = { hot:0, warm:0, pending:0, not_interested:0 };
    const byStage = {};
    for (const l of st.leads) {
      bySource[l.source] = (bySource[l.source] || 0) + 1;
      byTier[l.tier] = (byTier[l.tier] || 0) + 1;
      byStage[l.stage] = (byStage[l.stage] || 0) + 1;
      const val = (l.propertyInterestId && propMap[l.propertyInterestId]?.priceLakhs) || (l.budgetMaxLakhs ? Math.round(l.budgetMaxLakhs * 0.85) : 0);
      if (l.stage === 'closed_won') closedValueLakhs += val;
      else if (l.stage !== 'not_interested') pipelineValueLakhs += val;
    }
    return {
      totalLeads: st.leads.length,
      newToday: st.leads.filter(l => new Date(l.createdAt).getTime() >= startToday.getTime()).length,
      hotLeads: byTier.hot || 0,
      warmLeads: byTier.warm || 0,
      pendingQuestionnaire: byTier.pending || 0,
      notInterested: byTier.not_interested || 0,
      siteVisits: byStage.site_visit || 0,
      overdueCount: overdue.length,
      dueTodayCount: dueToday.length,
      unreadMessages: st.leads.reduce((s, l) => s + Number(l.unreadCount || 0), 0),
      pipelineValueLakhs, closedValueLakhs, bySource, byTier, byStage
    };
  }

  function evaluateQ(rawAnswers, qCfg) {
    let score = 0, disq = false, disqReason = '';
    const tags = new Set(), detailed = [], extracted = {};
    for (const q of qCfg.questions || []) {
      const v = rawAnswers[q.id];
      if (!v) continue;
      const opt = (q.options || []).find(o => o.id === v || o.label === v || o.waTitle === v);
      if (!opt) continue;
      score += Number(opt.score || 0);
      if (opt.tag) tags.add(opt.tag);
      if (opt.disqualify) { disq = true; disqReason = opt.label; }
      detailed.push({ prompt: q.shortLabel || q.text, value: opt.label });
      if (q.key === 'budget') { extracted.budgetLabel = opt.label; if (opt.meta?.maxLakhs) extracted.budgetMaxLakhs = opt.meta.maxLakhs; }
      else if (q.key === 'location') extracted.location = opt.label;
      else if (q.key === 'property_type') extracted.propertyType = opt.label;
      else if (q.key === 'timeline') extracted.timeline = opt.label;
      else if (q.key === 'financing') extracted.financing = opt.label;
    }
    const hot = Number(qCfg.thresholds?.hot ?? 70), warm = Number(qCfg.thresholds?.warm ?? 40);
    let tier = 'pending', stage = 'questionnaire_sent', mins = 1440;
    let finalScore = Math.max(0, Math.min(100, score));
    if (detailed.length === 0) { tier = 'pending'; stage = 'new'; }
    else if (disq) { finalScore = Math.min(finalScore, 15); tier = 'not_interested'; stage = 'not_interested'; tags.add('Opted Out'); mins = null; }
    else if (finalScore >= hot) { tier = 'hot'; stage = 'hot'; tags.add('Hot Lead'); mins = 30; }
    else if (finalScore >= warm) { tier = 'warm'; stage = 'warm'; tags.add('Warm Nurture'); mins = 1440; }
    else { tier = 'not_interested'; stage = 'not_interested'; tags.add('Low Intent'); mins = null; }
    return { score: finalScore, tier, suggestedStage: stage, disqualified: disq, tags: Array.from(tags), extracted, detailedAnswers: detailed, autoReminderMinutes: mins, summary: disq ? 'Marked Not Interested (' + disqReason + ').' : 'Scored ' + finalScore + '/100 (' + tier.toUpperCase() + ').' };
  }

  function matchProps(lead, props) {
    const lb = Number(lead.budgetMaxLakhs || 0);
    const ll = String(lead.preferredLocation || '').toLowerCase();
    const lt = String(lead.propertyType || '').toLowerCase();
    return props.map(p => {
      let ms = 0; const reasons = [];
      if (lb > 0 && p.priceLakhs) {
        const r = p.priceLakhs / lb;
        if (r <= 1.05 && r >= 0.65) { ms += 45; reasons.push('Within budget'); }
        else if (r <= 1.2) { ms += 25; reasons.push('Slightly above budget'); }
      }
      if (ll && ll !== 'open to suggestions' && p.location.toLowerCase().includes(ll)) { ms += 35; reasons.push('Matches ' + p.location); }
      if (lt && lt.split(/[\s/,]+/).some(tok => tok.length >= 3 && (p.type + ' ' + p.config).toLowerCase().includes(tok))) { ms += 20; reasons.push('Matches ' + p.type); }
      if (p.status === 'Available') ms += 5;
      return { ...p, matchScore: Math.min(100, ms), matchReasons: reasons };
    }).filter(p => p.matchScore >= 20 || (lb === 0 && !ll)).sort((a,b) => b.matchScore - a.matchScore);
  }

  function buildQText(lead, qCfg) {
    const first = String(lead.name || 'there').split(/\s+/)[0];
    const intro = (qCfg.introMessage || 'Hi {{name}}!').replaceAll('{{name}}', first).replaceAll('{{property}}', lead.campaign || 'our featured properties');
    const lines = [intro, ''];
    (qCfg.questions || []).slice(0,5).forEach((q, i) => {
      lines.push((i+1) + '. ' + q.text);
      lines.push('   Reply: ' + (q.options || []).map(o => o.waTitle || o.label).join(' / '));
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function jsonRes(obj, status=200) {
    return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/api/"]');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    const st = load();
    if (href.startsWith('/api/export/csv')) {
      const cols = ['ID','Name','Phone','Email','Source','Campaign','Stage','Tier','Score','Budget','Location','Timeline'];
      const escCsv = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; };
      const rows = [cols.join(','), ...st.leads.map(l => [l.id,l.name,l.phone,l.email,l.source,l.campaign,l.stage,l.tier,l.score,l.budgetLabel,l.preferredLocation,l.timeline].map(escCsv).join(','))];
      downloadBlob(rows.join('\n'), 'deepika-realities-leads.csv', 'text/csv');
    } else if (href.startsWith('/api/export/json')) {
      downloadBlob(JSON.stringify(st, null, 2), 'deepika-realities-backup.json', 'application/json');
    } else if (href.startsWith('/api/reminders/export/ics')) {
      const id = new URL(href, 'http://local').searchParams.get('id');
      const items = id ? st.reminders.filter(r => r.id === id) : st.reminders.filter(r => !r.completed);
      const fmt = iso => new Date(iso).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
      const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Deepika Realities//EN'];
      for (const r of items) {
        lines.push('BEGIN:VEVENT','UID:'+r.id+'@deepika-realities','DTSTAMP:'+fmt(new Date().toISOString()),'DTSTART:'+fmt(r.dueAt),'DTEND:'+fmt(new Date(new Date(r.dueAt).getTime()+1800000).toISOString()),'SUMMARY:'+(r.title||'Follow-up'),'END:VEVENT');
      }
      lines.push('END:VCALENDAR');
      downloadBlob(lines.join('\r\n'), 'deepika-realities-reminders.ics', 'text/calendar');
    }
  });

  const origFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    const u = typeof url === 'string' ? url : url.url;
    if (!u.startsWith('/api/')) return origFetch(url, opts);
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? (typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body) : {};
    const st = load();

    if (method === 'GET' && u === '/api/firebase-config') {
      return jsonRes({ enabled: false, config: null });
    }
    if (method === 'GET' && u === '/api/bootstrap') {
      return jsonRes({ stats: computeStats(st), leads: st.leads, reminders: st.reminders, properties: st.properties, questionnaire: st.questionnaire, templates: st.templates, config: sanitizeConfig(st.config), webhookLogs: st.webhookLogs });
    }
    if (method === 'GET' && u.startsWith('/api/quote/daily')) {
      const refresh = u.includes('refresh=1');
      const todayKey = new Date().toLocaleDateString('en-CA');
      const FALLBACK = [
        { text: 'Every sale has five basic obstacles: no need, no money, no hurry, no desire, no trust.', author: 'Zig Ziglar' },
        { text: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
        { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
        { text: 'The fortune is in the follow-up.', author: 'Jim Rohn' },
        { text: 'Strive not to be a success, but rather to be of value.', author: 'Albert Einstein' },
        { text: 'You don’t have to be great to start, but you have to start to be great.', author: 'Zig Ziglar' },
      ];
      let quote = null;
      try {
        const res = await origFetch(refresh ? 'https://dummyjson.com/quotes/random' : 'https://zenquotes.io/api/today');
        if (res.ok) {
          const d = await res.json();
          if (Array.isArray(d) && d[0] && d[0].q) {
            quote = { date: todayKey, text: d[0].q, author: d[0].a || 'Unknown', source: 'zenquotes.io', live: true };
          } else if (d && d.quote) {
            quote = { date: todayKey, text: d.quote, author: d.author || 'Unknown', source: 'dummyjson.com', live: true };
          }
        }
      } catch {}
      if (!quote) {
        try {
          const r2 = await origFetch('https://dummyjson.com/quotes/random');
          if (r2.ok) {
            const d2 = await r2.json();
            if (d2 && d2.quote) quote = { date: todayKey, text: d2.quote, author: d2.author || 'Unknown', source: 'dummyjson.com', live: true };
          }
        } catch {}
      }
      if (!quote) {
        const pick = FALLBACK[refresh ? Math.floor(Math.random() * FALLBACK.length) : Math.floor(Date.now() / 86400000) % FALLBACK.length];
        quote = { date: todayKey, text: pick.text, author: pick.author, source: 'curated', live: false };
      }
      return jsonRes({ quote });
    }
    if (method === 'GET' && u === '/api/leads') return jsonRes({ leads: st.leads, stats: computeStats(st) });
    if (method === 'POST' && u === '/api/leads') {
      const lead = { id: uid('lead'), name: body.name, phone: body.phone || '', email: body.email || '', source: body.source || 'facebook', campaign: body.campaign || 'Direct Inquiry', adName: '', stage: body.stage || 'new', tier: 'pending', score: 0, budgetLabel: body.budgetLabel || '', budgetMaxLakhs: 0, propertyType: body.propertyType || '', preferredLocation: body.preferredLocation || '', timeline: '', financing: '', propertyInterestId: body.propertyInterestId || null, tags: ['New Lead'], unreadCount: 0, lastContactAt: new Date().toISOString(), createdAt: new Date().toISOString(), answers: {}, messages: [{ id: uid('m'), channel: body.source || 'manual', direction: 'in', text: body.initialNote || 'Lead added.', createdAt: new Date().toISOString() }], notes: body.initialNote ? [{ id: uid('n'), text: body.initialNote, createdAt: new Date().toISOString() }] : [] };
      st.leads.unshift(lead);
      st.reminders.unshift({ id: uid('rem'), leadId: lead.id, title: 'Initial WhatsApp outreach to ' + lead.name, type: 'whatsapp', priority: 'high', dueAt: new Date(Date.now()+7200000).toISOString(), note: 'Send buyer questionnaire.', completed: false, createdAt: new Date().toISOString() });
      save(st);
      return jsonRes({ lead, stats: computeStats(st) }, 201);
    }
    const lm = u.match(/^\/api\/leads\/([^/]+)(?:\/(.+))?$/);
    if (lm) {
      const lid = decodeURIComponent(lm[1]), sub = lm[2] || '';
      const lead = st.leads.find(l => l.id === lid);
      if (!lead) return jsonRes({ error: 'Lead not found' }, 404);
      if (!sub && method === 'GET') return jsonRes({ lead, matchedProperties: matchProps(lead, st.properties), reminders: st.reminders.filter(r => r.leadId === lid) });
      if (!sub && method === 'PATCH') { Object.assign(lead, body); if (body.stage === 'not_interested') lead.tier = 'not_interested'; save(st); return jsonRes({ lead, stats: computeStats(st) }); }
      if (!sub && method === 'DELETE') { st.leads = st.leads.filter(l => l.id !== lid); st.reminders = st.reminders.filter(r => r.leadId !== lid); save(st); return jsonRes({ ok: true, stats: computeStats(st) }); }
      if (sub === 'messages' && method === 'POST') {
        const msg = { id: uid('m'), channel: body.channel || 'whatsapp', direction: body.direction || 'out', deliveryMode: 'simulated', text: body.text, createdAt: new Date().toISOString() };
        lead.messages.push(msg); lead.lastContactAt = msg.createdAt; if (msg.direction === 'out') lead.unreadCount = 0; save(st);
        return jsonRes({ message: msg, lead, stats: computeStats(st) }, 201);
      }
      if (sub === 'notes' && method === 'POST') {
        const note = { id: uid('n'), text: body.text, createdAt: new Date().toISOString() };
        lead.notes.unshift(note); save(st); return jsonRes({ note, lead }, 201);
      }
      if (sub === 'send-questionnaire' && method === 'POST') {
        const qText = buildQText(lead, st.questionnaire);
        const msg = { id: uid('m'), channel: 'whatsapp', direction: 'out', deliveryMode: 'simulated', text: qText, createdAt: new Date().toISOString() };
        lead.messages.push(msg); lead.lastContactAt = msg.createdAt; lead.unreadCount = 0;
        if (lead.stage === 'new') lead.stage = 'questionnaire_sent';
        if (!lead.tags.includes('Questionnaire Sent')) lead.tags.push('Questionnaire Sent');
        save(st); return jsonRes({ message: msg, lead, deliveryMode: 'simulated', stats: computeStats(st) });
      }
      if (sub === 'questionnaire' && method === 'POST') {
        const ev = evaluateQ(body.answers || {}, st.questionnaire);
        lead.answers = { ...(lead.answers || {}), ...(body.answers || {}) };
        lead.score = ev.score; lead.tier = ev.tier;
        if (ev.disqualified || !['site_visit','negotiation','closed_won'].includes(lead.stage)) lead.stage = ev.suggestedStage;
        if (ev.extracted.budgetLabel) lead.budgetLabel = ev.extracted.budgetLabel;
        if (ev.extracted.budgetMaxLakhs) lead.budgetMaxLakhs = ev.extracted.budgetMaxLakhs;
        if (ev.extracted.location) lead.preferredLocation = ev.extracted.location;
        if (ev.extracted.propertyType) lead.propertyType = ev.extracted.propertyType;
        if (ev.extracted.timeline) lead.timeline = ev.extracted.timeline;
        if (ev.extracted.financing) lead.financing = ev.extracted.financing;
        lead.tags = Array.from(new Set([...(lead.tags || []).filter(t => !['Awaiting Reply','Fresh Meta Lead','Hot Lead','Warm Nurture','Opted Out','Low Intent'].includes(t)), ...ev.tags]));
        lead.lastContactAt = new Date().toISOString();
        lead.messages.push({ id: uid('m'), channel: 'whatsapp', direction: 'in', text: 'Questionnaire completed — ' + ev.detailedAnswers.map(a => a.prompt + ': ' + a.value).join(' • '), createdAt: new Date().toISOString() });
        let createdReminder = null;
        if (ev.autoReminderMinutes) {
          createdReminder = { id: uid('rem'), leadId: lead.id, title: (ev.tier === 'hot' ? 'Call Hot Lead ' : 'Follow up Warm Lead ') + lead.name, type: ev.tier === 'hot' ? 'call' : 'whatsapp', priority: ev.tier === 'hot' ? 'high' : 'medium', dueAt: new Date(Date.now() + ev.autoReminderMinutes*60000).toISOString(), note: ev.summary, completed: false, createdAt: new Date().toISOString() };
          st.reminders.unshift(createdReminder);
        }
        save(st);
        return jsonRes({ lead, evaluation: ev, createdReminder, matchedProperties: matchProps(lead, st.properties), stats: computeStats(st) });
      }
    }
    if (method === 'PUT' && u === '/api/questionnaire') { st.questionnaire = { ...st.questionnaire, ...body }; save(st); return jsonRes({ questionnaire: st.questionnaire }); }
    if (method === 'GET' && u === '/api/reminders') return jsonRes({ reminders: st.reminders, stats: computeStats(st) });
    if (method === 'POST' && u === '/api/reminders') {
      const rem = { id: uid('rem'), leadId: body.leadId || null, title: body.title, type: body.type || 'call', priority: body.priority || 'medium', dueAt: new Date(body.dueAt).toISOString(), note: body.note || '', completed: false, createdAt: new Date().toISOString() };
      st.reminders.unshift(rem); save(st); return jsonRes({ reminder: rem, stats: computeStats(st) }, 201);
    }
    const rm = u.match(/^\/api\/reminders\/([^/]+)$/);
    if (rm) {
      const rid = decodeURIComponent(rm[1]);
      const rem = st.reminders.find(r => r.id === rid);
      if (!rem) return jsonRes({ error: 'Not found' }, 404);
      if (method === 'PATCH') {
        if (body.completed !== undefined) rem.completed = Boolean(body.completed);
        if (body.snoozeHours) rem.dueAt = new Date(Math.max(Date.now(), new Date(rem.dueAt).getTime()) + Number(body.snoozeHours)*3600000).toISOString();
        save(st); return jsonRes({ reminder: rem, stats: computeStats(st) });
      }
      if (method === 'DELETE') { st.reminders = st.reminders.filter(r => r.id !== rid); save(st); return jsonRes({ ok: true, stats: computeStats(st) }); }
    }
    if (method === 'POST' && u === '/api/properties') {
      const pl = Number(body.priceLakhs || 100);
      const imgs = Array.isArray(body.images) && body.images.length > 0
        ? body.images.map(x => IMG_FALLBACKS[x] || x).filter(Boolean).slice(0, 8)
        : [IMG_FALLBACKS[body.image] || body.image || Object.values(IMG_FALLBACKS)[0]];
      const prop = { id: uid('prop'), title: body.title, type: body.type || '3 BHK Apartment', config: body.config || '3 BHK', location: body.location || 'Whitefield', zone: 'East', priceLakhs: pl, priceDisplay: pl >= 100 ? '₹' + (pl/100).toFixed(2) + ' Cr' : '₹' + pl + ' L', areaSqft: body.areaSqft || '1,800 sq.ft', reraId: 'Pending RERA ID', status: 'Available', unitsLeft: Number(body.unitsLeft || 1), possession: body.possession || 'Ready to Move', image: imgs[0], images: imgs, highlights: String(body.highlights || '').split(',').map(s=>s.trim()).filter(Boolean) };
      st.properties.unshift(prop); save(st); return jsonRes({ property: prop }, 201);
    }
    const pm = u.match(/^\/api\/properties\/([^/]+)$/);
    if (pm && method === 'DELETE') { st.properties = st.properties.filter(p => p.id !== decodeURIComponent(pm[1])); save(st); return jsonRes({ ok: true }); }
    if (method === 'PUT' && u === '/api/integrations') {
      if (body.agent) st.config.agent = { ...st.config.agent, ...body.agent };
      if (body.meta) st.config.meta = { ...st.config.meta, ...body.meta };
      if (body.whatsapp) st.config.whatsapp = { ...st.config.whatsapp, ...body.whatsapp };
      save(st); return jsonRes({ config: sanitizeConfig(st.config) });
    }
    if (method === 'POST' && u === '/api/webhooks/meta') {
      const val = body?.entry?.[0]?.changes?.[0]?.value || {};
      const fm = {}; (val.field_data || []).forEach(f => fm[f.name] = f.values?.[0] || '');
      const src = val.platform === 'ig' || body.object === 'instagram' ? 'instagram' : 'facebook';
      const lead = { id: uid('lead'), name: fm.full_name || 'Meta Ad Lead', phone: fm.phone_number || '+91 98450 55112', email: '', source: src, campaign: val.campaign_name || 'Meta Lead Ad', adName: '', stage: 'questionnaire_sent', tier: 'pending', score: 0, budgetLabel: '', budgetMaxLakhs: 0, propertyType: '', preferredLocation: fm.city || '', timeline: '', financing: '', propertyInterestId: null, tags: ['Fresh Meta Lead', 'Questionnaire Sent'], unreadCount: 1, lastContactAt: new Date().toISOString(), createdAt: new Date().toISOString(), answers: {}, messages: [{ id: uid('m'), channel: src, direction: 'in', text: 'Lead captured via ' + src + ' ad.', createdAt: new Date().toISOString() }, { id: uid('m'), channel: 'whatsapp', direction: 'out', deliveryMode: 'simulated', text: buildQText({ name: fm.full_name || 'there', campaign: val.campaign_name }, st.questionnaire), createdAt: new Date().toISOString() }], notes: [] };
      st.leads.unshift(lead);
      st.reminders.unshift({ id: uid('rem'), leadId: lead.id, title: 'Check WhatsApp reply from ' + lead.name, type: 'whatsapp', priority: 'high', dueAt: new Date(Date.now()+7200000).toISOString(), note: 'Auto-created from ' + src + ' webhook.', completed: false, createdAt: new Date().toISOString() });
      st.webhookLogs.unshift({ id: uid('wh'), source: src, kind: 'lead', summary: 'New ' + src + ' lead: ' + lead.name + ' (' + lead.campaign + ')', status: 'processed', createdAt: new Date().toISOString() });
      save(st); return jsonRes({ ok: true, processed: 1, results: [{ action: 'created', leadId: lead.id, name: lead.name }] });
    }
    if (method === 'POST' && u === '/api/webhooks/whatsapp') {
      const msgObj = body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0] || {};
      const phoneDigits = String(msgObj.from || '').replace(/[^\d]/g,'').slice(-10);
      const lead = st.leads.find(l => String(l.phone || '').replace(/[^\d]/g,'').slice(-10) === phoneDigits) || st.leads[0];
      if (lead) {
        lead.messages.push({ id: uid('m'), channel: 'whatsapp', direction: 'in', text: msgObj.text?.body || 'Hi!', createdAt: new Date().toISOString() });
        lead.unreadCount = (lead.unreadCount || 0) + 1;
        lead.lastContactAt = new Date().toISOString();
        st.webhookLogs.unshift({ id: uid('wh'), source: 'whatsapp', kind: 'message', summary: 'Incoming WhatsApp reply from ' + lead.name, status: 'processed', createdAt: new Date().toISOString() });
      }
      save(st); return jsonRes({ ok: true, processed: 1 });
    }
    if (method === 'POST' && u === '/api/import/csv') {
      let count = 0;
      for (const r of body.rows || []) {
        if (!r.name && !r.phone) continue;
        st.leads.unshift({ id: uid('lead'), name: r.name || 'Imported Lead', phone: r.phone || '', email: r.email || '', source: r.source || 'facebook', campaign: r.campaign || 'CSV Import', adName: '', stage: 'new', tier: 'pending', score: 0, budgetLabel: r.budget || '', budgetMaxLakhs: 0, propertyType: r.propertyType || '', preferredLocation: r.location || '', timeline: r.timeline || '', financing: '', propertyInterestId: null, tags: ['CSV Import'], unreadCount: 0, lastContactAt: new Date().toISOString(), createdAt: new Date().toISOString(), answers: {}, messages: [], notes: [] });
        count++;
      }
      save(st); return jsonRes({ imported: count, stats: computeStats(st) });
    }
    if (method === 'POST' && u === '/api/reset-demo') {
      const fresh = clone(SEED); save(fresh);
      return jsonRes({ ok: true, stats: computeStats(fresh), leads: fresh.leads, reminders: fresh.reminders, properties: fresh.properties, questionnaire: fresh.questionnaire, templates: fresh.templates, config: sanitizeConfig(fresh.config), webhookLogs: fresh.webhookLogs });
    }
    return jsonRes({ error: 'Unknown route: ' + u }, 404);
  };
})();
"""

shim = shim.replace('__SEED__', json.dumps(store_data)).replace('__IMGS__', json.dumps(img_map))

fav32_b64 = base64.b64encode((ROOT / 'public/icons/favicon-32x32.png').read_bytes()).decode('ascii')
fav64_b64 = base64.b64encode((ROOT / 'public/icons/favicon-64x64.png').read_bytes()).decode('ascii')
bundled = html.replace('<link rel="stylesheet" href="/css/styles.css" />', f'<style>\n{css}\n</style>')
bundled = bundled.replace('<link rel="manifest" href="/manifest.json" />', '')
bundled = re.sub(r'<link rel="(?:shortcut )?icon"[^>]*/>\s*', '', bundled)
bundled = re.sub(
    r'<link rel="apple-touch-icon"[^>]*/>',
    f'<link rel="apple-touch-icon" href="data:image/png;base64,{fav64_b64}" />\n  <link rel="icon" type="image/png" sizes="32x32" href="data:image/png;base64,{fav32_b64}" />\n  <link rel="icon" type="image/png" sizes="64x64" href="data:image/png;base64,{fav64_b64}" />',
    bundled,
)
bundled = bundled.replace('<script type="module" src="/js/app.js"></script>', f'<script>\n{shim}\n{"".join(parts)}\n</script>')

DOCS_DIR = ROOT / 'docs'
DOCS_DIR.mkdir(parents=True, exist_ok=True)
(DOCS_DIR / '.nojekyll').write_text('', 'utf-8')
(DOCS_DIR / 'index.html').write_text(bundled, 'utf-8')

(MOBILE_WWW / 'index.html').write_text(bundled, 'utf-8')
ART_FILE.write_text(bundled, 'utf-8')
print(f'Built mobile-www/index.html ({(MOBILE_WWW / "index.html").stat().st_size // 1024} KB)')
print(f'Built docs/index.html ({(DOCS_DIR / "index.html").stat().st_size // 1024} KB)')
print(f'Updated {ART_FILE.name} ({ART_FILE.stat().st_size // 1024} KB)')
