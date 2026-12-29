'use strict';

const crypto = require('crypto');

const GRAPH_VERSION = 'v21.0';

/**
 * Verifies Meta X-Hub-Signature-256 header when appSecret is configured.
 */
function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return { verified: true, skipped: true };
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { verified: false, reason: 'Missing sha256 signature header' };
  }
  const expected =
    'sha256=' +
    crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  try {
    const a = Buffer.from(signatureHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return { verified: false, reason: 'Signature length mismatch' };
    const ok = crypto.timingSafeEqual(a, b);
    return { verified: ok, reason: ok ? undefined : 'Signature mismatch' };
  } catch (err) {
    return { verified: false, reason: err.message };
  }
}

/**
 * Fetches full Meta Lead Ads field_data from Graph API when an access token is configured.
 */
async function fetchMetaLeadDetails(leadgenId, accessToken) {
  if (!accessToken || !leadgenId) return null;
  try {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(leadgenId)}?fields=id,created_time,ad_id,ad_name,form_id,campaign_name,field_data,platform`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Sends a message through WhatsApp Business Cloud API when live credentials exist.
 * Otherwise simulates delivery locally so the CRM works immediately without keys.
 */
async function sendWhatsAppMessage({ to, text, buttons, config }) {
  const wa = config?.whatsapp || {};
  const cleanPhone = String(to || '').replace(/[^\d]/g, '');

  if (wa.accessToken && wa.phoneNumberId && cleanPhone) {
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(wa.phoneNumberId)}/messages`;
    let payload;
    if (Array.isArray(buttons) && buttons.length > 0 && buttons.length <= 3) {
      payload = {
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: String(text).slice(0, 1024) },
          action: {
            buttons: buttons.map((b) => ({
              type: 'reply',
              reply: {
                id: String(b.id).slice(0, 256),
                title: String(b.title).slice(0, 20),
              },
            })),
          },
        },
      };
    } else {
      payload = {
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'text',
        text: { preview_url: false, body: String(text).slice(0, 4096) },
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${wa.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `WhatsApp API error (${res.status})`;
      throw new Error(msg);
    }
    return {
      mode: 'live',
      providerMessageId: data?.messages?.[0]?.id || `wa_${crypto.randomUUID()}`,
    };
  }

  return {
    mode: 'simulated',
    providerMessageId: `sim_${crypto.randomUUID().slice(0, 10)}`,
  };
}

/**
 * Extracts normalized events from Facebook Lead Ads, Instagram DMs, or WhatsApp Cloud API webhooks.
 */
function parseMetaWebhookPayload(payload) {
  const events = [];
  if (!payload || typeof payload !== 'object') return events;

  // Allow simplified direct payload (handy for Zapier / Make / simulator)
  if (payload.simpleLead && typeof payload.simpleLead === 'object') {
    const sl = payload.simpleLead;
    events.push({
      kind: 'lead',
      source: sl.source || 'facebook',
      name: sl.name || 'Meta Ad Lead',
      phone: sl.phone || '',
      email: sl.email || '',
      campaign: sl.campaign || 'Meta Lead Ad Campaign',
      adName: sl.adName || '',
      preferredLocation: sl.location || '',
      budgetLabel: sl.budget || '',
      propertyType: sl.propertyType || '',
      note: sl.note || '',
      externalId: sl.externalId || `lead_${crypto.randomUUID().slice(0, 8)}`,
    });
    return events;
  }

  const obj = payload.object;
  const entries = Array.isArray(payload.entry) ? payload.entry : [];

  for (const entry of entries) {
    // Facebook Lead Ads & Instagram Lead Ads
    if (Array.isArray(entry.changes)) {
      for (const change of entry.changes) {
        if (change.field === 'leadgen' && change.value) {
          const val = change.value;
          const fieldMap = {};
          if (Array.isArray(val.field_data)) {
            for (const f of val.field_data) {
              fieldMap[String(f.name || '').toLowerCase()] = Array.isArray(f.values)
                ? f.values[0]
                : f.value;
            }
          }
          const isIg =
            val.platform === 'ig' ||
            val.platform === 'instagram' ||
            obj === 'instagram';
          events.push({
            kind: 'lead',
            source: isIg ? 'instagram' : 'facebook',
            leadgenId: val.leadgen_id || val.id,
            formId: val.form_id || '',
            adId: val.ad_id || '',
            adName: val.ad_name || '',
            campaign: val.campaign_name || (isIg ? 'Instagram Lead Ad' : 'Facebook Lead Ad'),
            name:
              fieldMap.full_name ||
              [fieldMap.first_name, fieldMap.last_name].filter(Boolean).join(' ') ||
              val.full_name ||
              'Meta Ad Lead',
            phone: fieldMap.phone_number || fieldMap.phone || val.phone || '',
            email: fieldMap.email || val.email || '',
            preferredLocation: fieldMap.city || fieldMap.location || val.location || '',
            budgetLabel: fieldMap.budget || val.budget || '',
            propertyType: fieldMap.property_type || '',
            externalId: val.leadgen_id || `meta_${crypto.randomUUID().slice(0, 8)}`,
          });
        }

        // WhatsApp Cloud API incoming messages
        if (change.field === 'messages' && change.value) {
          const val = change.value;
          const contacts = Array.isArray(val.contacts) ? val.contacts : [];
          const contactByWaId = {};
          for (const c of contacts) {
            contactByWaId[c.wa_id] = c.profile?.name || '';
          }
          const messages = Array.isArray(val.messages) ? val.messages : [];
          for (const msg of messages) {
            let text = '';
            let replyId = null;
            if (msg.type === 'text') {
              text = msg.text?.body || '';
            } else if (msg.type === 'interactive') {
              if (msg.interactive?.button_reply) {
                text = msg.interactive.button_reply.title || '';
                replyId = msg.interactive.button_reply.id || null;
              } else if (msg.interactive?.list_reply) {
                text = msg.interactive.list_reply.title || '';
                replyId = msg.interactive.list_reply.id || null;
              }
            } else if (msg.type === 'button') {
              text = msg.button?.text || '';
              replyId = msg.button?.payload || null;
            }
            events.push({
              kind: 'message',
              channel: 'whatsapp',
              fromPhone: msg.from || '',
              senderName: contactByWaId[msg.from] || 'WhatsApp Contact',
              text,
              replyId,
              providerMessageId: msg.id || `wa_${crypto.randomUUID().slice(0, 8)}`,
              timestamp: msg.timestamp
                ? new Date(Number(msg.timestamp) * 1000).toISOString()
                : new Date().toISOString(),
            });
          }
        }
      }
    }

    // Instagram / Facebook Messenger DMs
    if (Array.isArray(entry.messaging)) {
      for (const m of entry.messaging) {
        if (m.message && !m.message.is_echo) {
          events.push({
            kind: 'message',
            channel: obj === 'instagram' ? 'instagram' : 'facebook',
            externalSenderId: m.sender?.id || '',
            senderName:
              m.sender?.name ||
              (obj === 'instagram' ? 'Instagram DM Lead' : 'Facebook Messenger Lead'),
            text: m.message.text || m.message.quick_reply?.payload || '',
            replyId: m.message.quick_reply?.payload || null,
            providerMessageId: m.message.mid || `msg_${crypto.randomUUID().slice(0, 8)}`,
            timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : new Date().toISOString(),
          });
        }
      }
    }
  }

  return events;
}

module.exports = {
  GRAPH_VERSION,
  verifyMetaSignature,
  fetchMetaLeadDetails,
  sendWhatsAppMessage,
  parseMetaWebhookPayload,
};
