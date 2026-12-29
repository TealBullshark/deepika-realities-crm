'use strict';

const fs = require('fs');
const path = require('path');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { createSeedData, uid } = require('./store');

let firebaseCfg = null;
try {
  const cfgPath = path.join(__dirname, '..', 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    firebaseCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  }
} catch {
  firebaseCfg = null;
}

const USE_FIRESTORE =
  Boolean(firebaseCfg && firebaseCfg.projectId && firebaseCfg.firestoreDatabaseId) &&
  process.env.USE_FIRESTORE !== '0';

let appInstance = null;
let dbInstance = null;
let authInstance = null;

function initAdmin() {
  if (!USE_FIRESTORE) return null;
  if (!appInstance) {
    appInstance = getApps()[0] || initializeApp({ projectId: firebaseCfg.projectId });
    dbInstance = getFirestore(appInstance, firebaseCfg.firestoreDatabaseId);
    dbInstance.settings({ ignoreUndefinedProperties: true });
    authInstance = getAuth(appInstance);
  }
  return { app: appInstance, db: dbInstance, auth: authInstance };
}

function getFirebaseClientConfig() {
  if (!firebaseCfg) return null;
  return {
    apiKey: firebaseCfg.apiKey,
    appId: firebaseCfg.appId,
    authDomain: firebaseCfg.authDomain,
    messagingSenderId: firebaseCfg.messagingSenderId,
    projectId: firebaseCfg.projectId,
    storageBucket: firebaseCfg.storageBucket,
    firestoreDatabaseId: firebaseCfg.firestoreDatabaseId,
  };
}

async function verifyBearerToken(req) {
  const admin = initAdmin();
  if (!admin) return null;
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) return null;
  const idToken = header.slice(7).trim();
  if (!idToken) return null;
  try {
    return await admin.auth.verifyIdToken(idToken);
  } catch {
    return null;
  }
}

async function ensureUserProfile(decodedToken) {
  const { db } = initAdmin();
  const ref = db.collection('users').doc(decodedToken.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      uid: decodedToken.uid,
      email: decodedToken.email || '',
      displayName: decodedToken.name || (decodedToken.email || 'Agent').split('@')[0],
      photoURL: decodedToken.picture || '',
      createdAt: new Date().toISOString(),
    });
  }
}

/**
 * Seeds a brand-new authenticated user's CRM workspace once in Firestore.
 */
async function seedWorkspaceInFirestore(ownerId, agentOverrides = {}) {
  const { db } = initAdmin();
  const seed = createSeedData();
  const now = new Date().toISOString();

  const workspaceDoc = {
    ownerId,
    agent: {
      ...seed.config.agent,
      name: agentOverrides.name || seed.config.agent.name,
    },
    meta: seed.config.meta,
    whatsapp: seed.config.whatsapp,
    questionnaire: seed.questionnaire,
    templates: seed.templates,
    webhookLogs: seed.webhookLogs,
    dailyQuote: null,
    seeded: true,
    createdAt: now,
    updatedAt: now,
  };

  const batch = db.batch();
  batch.set(db.collection('workspaces').doc(ownerId), workspaceDoc);

  for (const l of seed.leads) {
    const docId = `${ownerId}_${l.id}`;
    batch.set(db.collection('leads').doc(docId), { ...l, id: docId, ownerId });
  }
  for (const r of seed.reminders) {
    const docId = `${ownerId}_${r.id}`;
    const mappedLeadId = r.leadId ? `${ownerId}_${r.leadId}` : null;
    batch.set(db.collection('reminders').doc(docId), {
      ...r,
      id: docId,
      leadId: mappedLeadId,
      ownerId,
    });
  }
  for (const p of seed.properties) {
    const docId = `${ownerId}_${p.id}`;
    batch.set(db.collection('properties').doc(docId), {
      ...p,
      id: docId,
      ownerId,
      images: Array.isArray(p.images) ? p.images : [p.image],
      createdAt: now,
    });
  }

  // Register default webhook routing if not yet claimed (single-owner Meta webhook delivery)
  const routingRef = db.collection('webhook_routing').doc('default');
  const routingSnap = await routingRef.get();
  if (!routingSnap.exists) {
    batch.set(routingRef, {
      ownerId,
      verifyToken: seed.config.meta.verifyToken,
      updatedAt: now,
    });
  }

  await batch.commit();
}

/**
 * Loads an owner's full CRM workspace into the exact shape expected by server.js route handlers.
 */
async function loadWorkspace(ownerId, decodedToken = null) {
  const { db } = initAdmin();
  const wsRef = db.collection('workspaces').doc(ownerId);
  let wsSnap = await wsRef.get();

  if (!wsSnap.exists) {
    await seedWorkspaceInFirestore(ownerId, {
      name: 'Deepika',
    });
    wsSnap = await wsRef.get();
  }

  const ws = wsSnap.data();

  const [leadsSnap, remSnap, propSnap] = await Promise.all([
    db.collection('leads').where('ownerId', '==', ownerId).get(),
    db.collection('reminders').where('ownerId', '==', ownerId).get(),
    db.collection('properties').where('ownerId', '==', ownerId).get(),
  ]);

  const leads = leadsSnap.docs
    .map((d) => d.data())
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const reminders = remSnap.docs
    .map((d) => d.data())
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const properties = propSnap.docs
    .map((d) => d.data())
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return {
    ownerId,
    config: {
      agent: ws.agent || {},
      meta: ws.meta || {},
      whatsapp: ws.whatsapp || {},
    },
    questionnaire: ws.questionnaire || { questions: [], thresholds: { hot: 70, warm: 40 } },
    templates: ws.templates || [],
    webhookLogs: ws.webhookLogs || [],
    dailyQuote: ws.dailyQuote || null,
    leads,
    reminders,
    properties,
  };
}

/**
 * Persists changes made by route handlers back to Firestore for an owner.
 * Simple, deterministic snapshot diffing inside batched writes (<= 400 ops/batch).
 */
async function persistWorkspaceDiff(ownerId, before, after) {
  const { db } = initAdmin();
  const ops = [];

  const wsFieldsChanged =
    JSON.stringify(before.config) !== JSON.stringify(after.config) ||
    JSON.stringify(before.questionnaire) !== JSON.stringify(after.questionnaire) ||
    JSON.stringify(before.templates) !== JSON.stringify(after.templates) ||
    JSON.stringify(before.webhookLogs) !== JSON.stringify(after.webhookLogs) ||
    JSON.stringify(before.dailyQuote) !== JSON.stringify(after.dailyQuote);

  if (wsFieldsChanged) {
    ops.push({
      type: 'set',
      ref: db.collection('workspaces').doc(ownerId),
      data: {
        ownerId,
        agent: after.config.agent,
        meta: after.config.meta,
        whatsapp: after.config.whatsapp,
        questionnaire: after.questionnaire,
        templates: after.templates,
        webhookLogs: after.webhookLogs.slice(0, 60),
        dailyQuote: after.dailyQuote || null,
        seeded: true,
        createdAt: before.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      merge: true,
    });

    // Keep server-only webhook routing verifyToken synced if this owner owns default routing
    if (after.config.meta?.verifyToken !== before.config.meta?.verifyToken) {
      const routingSnap = await db.collection('webhook_routing').doc('default').get();
      if (routingSnap.exists && routingSnap.data().ownerId === ownerId) {
        ops.push({
          type: 'set',
          ref: db.collection('webhook_routing').doc('default'),
          data: {
            ownerId,
            verifyToken: after.config.meta.verifyToken,
            updatedAt: new Date().toISOString(),
          },
          merge: true,
        });
      }
    }
  }

  const diffCollection = (colName, oldArr, newArr) => {
    const oldMap = new Map(oldArr.map((x) => [x.id, x]));
    const newMap = new Map(newArr.map((x) => [x.id, x]));

    for (const [id, item] of newMap.entries()) {
      const prev = oldMap.get(id);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) {
        const docData = {
          ...item,
          ownerId,
          id,
          createdAt: item.createdAt || new Date().toISOString(),
        };
        ops.push({
          type: 'set',
          ref: db.collection(colName).doc(id),
          data: docData,
        });
      }
    }
    for (const id of oldMap.keys()) {
      if (!newMap.has(id)) {
        ops.push({
          type: 'delete',
          ref: db.collection(colName).doc(id),
        });
      }
    }
  };

  diffCollection('leads', before.leads, after.leads);
  diffCollection('reminders', before.reminders, after.reminders);
  diffCollection('properties', before.properties, after.properties);

  // Commit in chunks of 400
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    for (const op of ops.slice(i, i + 400)) {
      if (op.type === 'delete') batch.delete(op.ref);
      else if (op.merge) batch.set(op.ref, op.data, { merge: true });
      else batch.set(op.ref, op.data);
    }
    await batch.commit();
  }
}

async function resetWorkspaceInFirestore(ownerId) {
  const { db } = initAdmin();
  const [leadsSnap, remSnap, propSnap] = await Promise.all([
    db.collection('leads').where('ownerId', '==', ownerId).get(),
    db.collection('reminders').where('ownerId', '==', ownerId).get(),
    db.collection('properties').where('ownerId', '==', ownerId).get(),
  ]);
  const delBatch = db.batch();
  leadsSnap.docs.forEach((d) => delBatch.delete(d.ref));
  remSnap.docs.forEach((d) => delBatch.delete(d.ref));
  propSnap.docs.forEach((d) => delBatch.delete(d.ref));
  delBatch.delete(db.collection('workspaces').doc(ownerId));
  await delBatch.commit();

  await seedWorkspaceInFirestore(ownerId, { name: 'Deepika' });
  return await loadWorkspace(ownerId);
}

async function getWebhookRoutingOwner() {
  const { db } = initAdmin();
  const snap = await db.collection('webhook_routing').doc('default').get();
  if (!snap.exists) return null;
  return snap.data();
}

async function getGlobalDailyQuote() {
  const { db } = initAdmin();
  const snap = await db.collection('webhook_routing').doc('daily_quote').get();
  if (!snap.exists) return null;
  return snap.data();
}

async function saveGlobalDailyQuote(quote) {
  const { db } = initAdmin();
  await db.collection('webhook_routing').doc('daily_quote').set(quote);
}

module.exports = {
  USE_FIRESTORE,
  firebaseCfg,
  initAdmin,
  getFirebaseClientConfig,
  verifyBearerToken,
  ensureUserProfile,
  loadWorkspace,
  persistWorkspaceDiff,
  resetWorkspaceInFirestore,
  getWebhookRoutingOwner,
  getGlobalDailyQuote,
  saveGlobalDailyQuote,
  uid,
};
