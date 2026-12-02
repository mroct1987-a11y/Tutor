/* ============================================================
   محفظة المعلم — Activation Worker (Cloudflare Workers, free plan) — v1.1.2
   v1.1.2: OPTIONS preflight returns a null-body 204 (a body on 204 threw 1101 on every preflight)
   POST /activate  {device:"XXXX-XXXX", code:"XXXXX-XXXXX[.raw]"}
     raw plan: T<days> تجريبي | M<months> شهر | Y<years> سنة | L دائم
     -> {valid:true, plan:"trial"|"month"|"year"|"lifetime", planLabel, expires:"YYYY-MM-DD"|null, code}
     -> {valid:false, reason:"bad_code"|"revoked"|"expired"|"bad_request"}
   POST /admin {secret, device, action:"suspend"|"resume"|"status"}
     -> {ok:true, record} | {ok:false}
   Secrets (Workers → Settings → Variables and Secrets):
     SECRET (required)  |  LEGACY_SECRET (optional migration)
   KV binding: ACT_STORE
   ============================================================ */

const A32 = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const enc = new TextEncoder();

async function hmacBytes(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function actMac(secret, dev, raw) {
  const h = await hmacBytes(secret, dev + '|' + raw);
  let s = '';
  for (let i = 0; i < 10; i++) s += A32[(h[i] * 7 + h[i + 10]) % A32.length];
  return s.slice(0, 5) + '-' + s.slice(5);
}
function timingSafeEq(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/* Parse "XXXXX-XXXXX[.PLAN[.<wm>]]" — PLAN: T<days> | M<months> | Y<years> | L */
function parseCode(v) {
  v = (v || '').replace(/[​-‏‪-‮⁦-⁩﻿]/g, '');
  const g = /(^|[^A-Za-z0-9])([A-Za-z2-9]{5})\s?-?\s?([A-Za-z2-9]{5})(?![A-Za-z0-9])(?:[ \t]*(\.[A-Za-z0-9_.\-]*))?/.exec(v);
  if (!g) return null;
  const m = (g[2] + g[3]).toUpperCase();
  const rest = (g[4] || '').slice(1);
  let raw = rest, plan = 'lifetime', days = 0;
  const sg = rest.split('.');
  const tm = /^T(\d{1,3})$/i.exec(sg[0]), mm = /^M(\d{1,2})$/i.exec(sg[0]),
        ym = /^Y(\d{1,2})$/i.exec(sg[0]), lm = /^L$/i.exec(sg[0]);
  if (tm)      { plan = 'trial';    days = Math.max(1, Math.min(365, parseInt(tm[1], 10) || 0)); }
  else if (mm) { plan = 'month';    days = 30 * Math.max(1, Math.min(12, parseInt(mm[1], 10) || 1)); }
  else if (ym) { plan = 'year';     days = 365 * Math.max(1, Math.min(5, parseInt(ym[1], 10) || 1)); }
  else if (lm) { plan = 'lifetime'; days = 0; }
  if (tm || mm || ym || lm) raw = sg[0].toUpperCase() + (sg.length > 1 ? '.' + sg.slice(1).join('.') : '');
  return { m: m.slice(0, 5) + '-' + m.slice(5), raw: raw, plan: plan, days: days };
}
const PLAN_LABEL = { trial: 'تجريبي', month: 'شهر', year: 'سنة', lifetime: 'دائم' };
function todayStr() { return new Date().toISOString().slice(0, 10); }
function plusDays(n) { return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

function json(o, st) {
  const status = st || 200;
  /* 204/304 must have a null body: a body here makes Workers throw and the
     request fails with a 1101 error (this broke every preflight). */
  if (status === 204 || status === 304)
    return new Response(null, { status, headers: CORS });
  return new Response(JSON.stringify(o), {
    status,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, CORS)
  });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400'
        }
      });
    }
    if (req.method !== 'POST') return json({ valid: false, reason: 'bad_request' }, 404);

    let body;
    try { body = await req.json(); } catch (e) { return json({ valid: false, reason: 'bad_request' }, 400); }

    /* ---------- admin: suspend / resume / status ---------- */
    if (url.pathname.startsWith('/admin')) {
      if (!env.SECRET || !timingSafeEq(body.secret || '', env.SECRET))
        return json({ ok: false, reason: 'auth' }, 403);
      const device = String(body.device || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
      if (!/^[A-Z2-9]{8}$/.test(device)) return json({ ok: false, reason: 'bad_request' }, 400);
      const key = 'act:' + device;
      let rec = null;
      try { rec = await env.ACT_STORE.get(key, 'json'); } catch (e) {}
      if (body.action === 'status') return json({ ok: true, record: rec });
      if (!rec) return json({ ok: false, reason: 'not_found' }, 404);
      rec.rev = body.action === 'suspend';
      try { await env.ACT_STORE.put(key, JSON.stringify(rec)); } catch (e) {}
      return json({ ok: true, record: rec });
    }

    if (!url.pathname.startsWith('/activate')) return json({ valid: false, reason: 'bad_request' }, 404);

    const device = String(body.device || body.deviceCode || '').toUpperCase().replace(/[^A-Z2-9]/g, '');
    if (!/^[A-Z2-9]{8}$/.test(device)) return json({ valid: false, reason: 'bad_request' }, 400);
    const a = parseCode(String(body.code || ''));
    if (!a) return json({ valid: false, reason: 'bad_code' });

    /* 1) verify the code against the current secret (or legacy) */
    let ok = false;
    if (env.SECRET && timingSafeEq(await actMac(env.SECRET, device, a.raw), a.m)) ok = true;
    else if (env.LEGACY_SECRET && timingSafeEq(await actMac(env.LEGACY_SECRET, device, a.raw), a.m)) ok = true;
    if (!ok) return json({ valid: false, reason: 'bad_code' });

    /* 2) re-issue the code under the current secret */
    const code = await actMac(env.SECRET, device, a.raw);

    /* 3) activation record: idempotent per plan, revocable, expiring */
    const key = 'act:' + device;
    let rec = null;
    try { rec = await env.ACT_STORE.get(key, 'json'); } catch (e) {}
    if (rec && rec.rev) return json({ valid: false, reason: 'revoked' });

    let plan = a.plan, expires = null;
    if (a.days > 0) {
      if (rec && rec.plan === plan && rec.expires) expires = rec.expires;  /* re-entry of same plan keeps original expiry */
      else expires = plusDays(a.days);
    }
    if (expires && expires < todayStr()) return json({ valid: false, reason: 'expired', plan: plan, expires: expires });

    try {
      await env.ACT_STORE.put(key, JSON.stringify({
        code: code, plan: plan, expires: expires,
        wm: a.raw || '', at: rec && rec.at ? rec.at : todayStr(),
        rev: false
      }));
    } catch (e) { /* KV down: activation itself is stateless */ }

    return json({ valid: true, plan: plan, planLabel: PLAN_LABEL[plan], expires: expires, code: code });
  }
};
