export const STAGES = [
  { id: 'new', label: 'New Lead', color: '#3B78B8' },
  { id: 'questionnaire_sent', label: 'WA Survey Sent', color: '#7D6BA8' },
  { id: 'hot', label: 'Hot / Interested', color: '#C2412D' },
  { id: 'warm', label: 'Warm / Follow-up', color: '#B2700A' },
  { id: 'site_visit', label: 'Site Visit', color: '#1B6B52' },
  { id: 'negotiation', label: 'Negotiation', color: '#0F6B7A' },
  { id: 'closed_won', label: 'Closed Won', color: '#1D7A4C' },
  { id: 'not_interested', label: 'Not Interested', color: '#7A7771' },
];

export const STAGE_MAP = Object.fromEntries(STAGES.map((s) => [s.id, s]));

export const TIER_LABEL = {
  hot: 'Hot / Interested',
  warm: 'Warm / Follow-up',
  pending: 'Awaiting Survey',
  not_interested: 'Not Interested',
};

export const CHANNELS = {
  whatsapp: {
    label: 'WhatsApp',
    short: 'WA',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
  },
  instagram: {
    label: 'Instagram',
    short: 'IG',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg>`,
  },
  facebook: {
    label: 'Facebook',
    short: 'FB',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>`,
  },
  manual: {
    label: 'Direct',
    short: 'DIR',
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>`,
  },
};

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatINRFromLakhs(lakhs) {
  const n = Number(lakhs || 0);
  if (!n) return '₹0';
  if (n >= 100) return `₹${(n / 100).toFixed(2).replace(/\.00$/, '')} Cr`;
  return `₹${Math.round(n)} L`;
}

export function relativeTime(iso) {
  if (!iso) return '—';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diffSec < 60 && diffSec >= -60) return 'just now';
  if (diffSec > 0) {
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 7 * 86400) return `${Math.floor(diffSec / 86400)}d ago`;
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  const ahead = -diffSec;
  if (ahead < 3600) return `in ${Math.max(1, Math.floor(ahead / 60))}m`;
  if (ahead < 86400) return `in ${Math.floor(ahead / 3600)}h`;
  return `in ${Math.floor(ahead / 86400)}d`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function toLocalDatetimeInput(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 2 * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function channelBadge(source) {
  const ch = CHANNELS[source] || CHANNELS.manual;
  const cls = CHANNELS[source] ? `ch-${source}` : 'ch-manual';
  return `<span class="ch-badge ${cls}">${ch.icon}<span>${esc(ch.label)}</span></span>`;
}

export function tierBadge(tier) {
  const t = tier || 'pending';
  return `<span class="badge badge-${esc(t)}">${esc(TIER_LABEL[t] || t)}</span>`;
}

export function scorePill(score) {
  const s = Number(score || 0);
  const cls = s >= 70 ? 'score-high' : s >= 40 ? 'score-mid' : 'score-low';
  return `<span class="score-pill ${cls}">${s}</span>`;
}

export function buildWaLink(phone, text = '') {
  const clean = String(phone || '').replace(/[^\d]/g, '');
  if (!clean) return '#';
  return `https://wa.me/${clean}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

let __tokenProvider = null;
const API_BASE = typeof window !== 'undefined' && window.__DEEPIKA_API_BASE__ ? String(window.__DEEPIKA_API_BASE__).replace(/\/$/, '') : '';

export function setAuthTokenProvider(fn) {
  __tokenProvider = fn;
}

export function apiUrl(path) {
  return path.startsWith('/api/') ? `${API_BASE}${path}` : path;
}

export async function api(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (__tokenProvider && url.startsWith('/api/') && url !== '/api/firebase-config') {
    const token = await __tokenProvider().catch(() => null);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const opts = {
    method: options.method || 'GET',
    headers,
  };
  if (options.body !== undefined) {
    opts.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }
  const res = await fetch(apiUrl(url), opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function parseCsv(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const pick = (row, keys) => {
    for (const k of keys) {
      const idx = headers.findIndex((h) => h.includes(k));
      if (idx >= 0 && row[idx]) return row[idx];
    }
    return '';
  };
  return lines.slice(1).map((line) => {
    const row = splitLine(line);
    return {
      name: pick(row, ['name', 'full']),
      phone: pick(row, ['phone', 'mobile', 'whatsapp', 'number']),
      email: pick(row, ['email', 'mail']),
      source: pick(row, ['source', 'channel', 'platform']) || 'facebook',
      campaign: pick(row, ['campaign', 'ad', 'form']),
      location: pick(row, ['location', 'city', 'area', 'locality']),
      budget: pick(row, ['budget', 'price']),
      propertyType: pick(row, ['type', 'property', 'bhk']),
      timeline: pick(row, ['timeline', 'when']),
    };
  });
}
