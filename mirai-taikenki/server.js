const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { load, save } = require('./lib/db');
const { FIELDS, validate } = require('./lib/fields');
const R = require('./lib/render');

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || crypto.randomBytes(12).toString('base64url');
const DAY = 24 * 60 * 60 * 1000;
const ALLOWED_CLIENT_EVENTS = new Set(['form_start']);

const rand = (n) => crypto.randomBytes(n).toString('base64url');
const safeEq = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function readBody(req, limit = 200 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'text/html; charset=utf-8', headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers });
  res.end(body);
}
const redirect = (res, to) => { res.writeHead(303, { Location: to }); res.end(); };

// --- 集計ヘルパー ---
function logEvent(db, type, ctx, extra = {}) {
  db.events.push({ type, vid: ctx.vid, ref: ctx.ref || null, at: Date.now(), ...extra });
}
function viewCounter(db) {
  return (id) => Object.keys(db.views[id] || {}).length;
}
function publicStories(db) {
  return db.stories.filter((s) => s.status === 'published').sort((a, b) => b.createdAt - a.createdAt);
}
function storyValues(s) {
  const v = {};
  for (const f of FIELDS) v[f.key] = s[f.key];
  return v;
}

function metrics(db) {
  const real = db.stories.filter((s) => !s.sample);
  const uniq = (type, pred = () => true) => new Set(db.events.filter((e) => e.type === type && pred(e)).map((e) => e.vid)).size;
  const count = viewCounter(db);
  const daysOpened = (s) => new Set(db.events.filter((e) => e.type === 'my_view' && e.storyId === s.id).map((e) => new Date(e.at + 9 * 3600e3).toISOString().slice(0, 10))).size;

  const m = {
    invited: Object.values(db.invites).reduce((a, b) => a + b, 0),
    viewed: uniq('form_view'),
    started: uniq('form_start'),
    submitted: real.length,
    optIn: real.filter((s) => s.offerOptIn).length,
    showRealName: real.filter((s) => s.showRealName).length,
    companyFilled: real.filter((s) => s.company).length,
    showCompany: real.filter((s) => s.showCompany).length,
    optInShowCompany: real.filter((s) => s.offerOptIn && s.showCompany).length,
    storiesRead: real.filter((s) => count(s.id) > 0).length,
    returned: real.filter((s) => daysOpened(s) >= 2).length,
    edited: real.filter((s) => s.updatedAt > s.createdAt).length,
  };

  const refs = new Set([...Object.keys(db.invites), ...db.events.filter((e) => e.type === 'form_view').map((e) => e.ref || '（なし）'), ...real.map((s) => s.ref || '（なし）')]);
  const rows = [...refs].sort().map((ref) => {
    const match = (e) => (e.ref || '（なし）') === ref;
    const subs = real.filter(match);
    return { ref, invited: db.invites[ref], viewed: uniq('form_view', match), started: uniq('form_start', match), submitted: subs.length, optIn: subs.filter((s) => s.offerOptIn).length };
  });
  return { m, rows };
}

function toCsv(db) {
  const count = viewCounter(db);
  const cols = ['id', 'createdAt', 'updatedAt', 'status', 'sample', 'ref', ...FIELDS.map((f) => f.key), 'views'];
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // 表計算ソフトの数式として実行されないように
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [cols.join(',')];
  for (const s of db.stories) {
    const row = { ...s, createdAt: new Date(s.createdAt).toISOString(), updatedAt: new Date(s.updatedAt).toISOString(), views: count(s.id) };
    lines.push(cols.map((c) => cell(row[c])).join(','));
  }
  return '﻿' + lines.join('\r\n');
}

// --- ルーティング ---
const routes = [];
const on = (method, pattern, handler) => routes.push({ method, pattern, handler });

on('GET', /^\/$/, (ctx) => {
  const db = load();
  const filter = { industry: ctx.query.get('industry') || '', major: ctx.query.get('major') || '' };
  const stories = publicStories(db).filter((s) => (!filter.industry || s.industry === filter.industry) && (!filter.major || s.major === filter.major));
  send(ctx.res, 200, R.home({ stories, viewCount: viewCounter(db), filter }));
});

on('GET', /^\/stories\/([\w-]+)$/, (ctx, id) => {
  const db = load();
  const s = db.stories.find((x) => x.id === id);
  if (!s || (s.status !== 'published' && !ctx.isAdmin)) return send(ctx.res, 404, R.message('見つかりません', 'この体験記は公開されていないか、削除されました。'));
  // 「読まれた数」：同じ人は1回だけ。書いた本人と運営の閲覧は数えない。
  if (ctx.vid !== s.authorVid && !ctx.isAdmin) {
    db.views[id] ??= {};
    if (!db.views[id][ctx.vid]) { db.views[id][ctx.vid] = Date.now(); save(); }
  }
  send(ctx.res, 200, R.story({ s, views: viewCounter(db)(id) }));
});

on('GET', /^\/write$/, (ctx) => {
  const db = load();
  logEvent(db, 'form_view', ctx);
  save();
  send(ctx.res, 200, R.writeForm({}));
});

on('POST', /^\/write$/, async (ctx) => {
  const params = new URLSearchParams(await readBody(ctx.req));
  const { values, errors } = validate(params);
  if (Object.keys(errors).length) return send(ctx.res, 422, R.writeForm({ values, errors }));
  const db = load();
  const now = Date.now();
  const s = { id: rand(6), editToken: rand(24), ...values, ref: ctx.ref || null, authorVid: ctx.vid, status: 'published', sample: false, createdAt: now, updatedAt: now };
  db.stories.push(s);
  logEvent(db, 'submitted', ctx, { storyId: s.id, offerOptIn: s.offerOptIn });
  save();
  redirect(ctx.res, `/my/${s.editToken}?new=1`);
});

const byToken = (db, token) => db.stories.find((s) => safeEq(token, s.editToken));

on('GET', /^\/my\/([\w-]+)$/, (ctx, token) => {
  const db = load();
  const s = byToken(db, token);
  if (!s) return send(ctx.res, 404, R.message('見つかりません', 'URLが正しいか確認してください。'));
  logEvent(db, 'my_view', ctx, { storyId: s.id });
  save();
  const seen = Object.values(db.views[s.id] || {});
  const host = ctx.req.headers.host || `localhost:${PORT}`;
  send(ctx.res, 200, R.myPage({
    s, views: seen.length, views7: seen.filter((t) => t > Date.now() - 7 * DAY).length,
    baseUrl: `${ctx.req.headers['x-forwarded-proto'] || 'http'}://${host}`,
    justCreated: ctx.query.has('new'), justSaved: ctx.query.has('saved'),
  }), undefined, { 'Cache-Control': 'no-store' });
});

on('GET', /^\/my\/([\w-]+)\/edit$/, (ctx, token) => {
  const s = byToken(load(), token);
  if (!s) return send(ctx.res, 404, R.message('見つかりません', 'URLが正しいか確認してください。'));
  send(ctx.res, 200, R.writeForm({ values: storyValues(s), mode: 'edit', action: `/my/${token}/edit` }));
});

on('POST', /^\/my\/([\w-]+)\/edit$/, async (ctx, token) => {
  const db = load();
  const s = byToken(db, token);
  if (!s) return send(ctx.res, 404, R.message('見つかりません', 'URLが正しいか確認してください。'));
  const { values, errors } = validate(new URLSearchParams(await readBody(ctx.req)));
  if (Object.keys(errors).length) return send(ctx.res, 422, R.writeForm({ values, errors, mode: 'edit', action: `/my/${token}/edit` }));
  const offerChanged = s.offerOptIn !== values.offerOptIn;
  Object.assign(s, values, { updatedAt: Date.now() });
  logEvent(db, 'edited', ctx, { storyId: s.id, ...(offerChanged ? { offerOptIn: values.offerOptIn } : {}) });
  save();
  redirect(ctx.res, `/my/${token}?saved=1`);
});

on('POST', /^\/api\/events$/, async (ctx) => {
  let body = {};
  try { body = JSON.parse(await readBody(ctx.req, 2048)); } catch { /* 無視 */ }
  if (ALLOWED_CLIENT_EVENTS.has(body.type)) {
    const db = load();
    if (!db.events.some((e) => e.type === body.type && e.vid === ctx.vid)) { logEvent(db, body.type, ctx); save(); }
  }
  send(ctx.res, 204, '');
});

// --- 運営 ---
const requireAdmin = (fn) => (ctx, ...args) => (ctx.isAdmin ? fn(ctx, ...args) : send(ctx.res, 403, R.message('権限がありません', '運営用のURL（?token=…）から開いてください。', '')));

on('GET', /^\/admin$/, (ctx) => {
  const t = ctx.query.get('token');
  if (t && safeEq(t, ADMIN_TOKEN)) {
    ctx.setCookie(`adm=${encodeURIComponent(ADMIN_TOKEN)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${30 * 86400}`);
    return redirect(ctx.res, '/admin');
  }
  return requireAdmin(() => {
    const db = load();
    const { m, rows } = metrics(db);
    const stories = [...db.stories].sort((a, b) => b.createdAt - a.createdAt);
    send(ctx.res, 200, R.admin({ m, rows, stories, viewCount: viewCounter(db), settings: db.settings }), undefined, { 'Cache-Control': 'no-store' });
  })(ctx);
});

on('POST', /^\/admin\/invites$/, requireAdmin(async (ctx) => {
  const p = new URLSearchParams(await readBody(ctx.req));
  const ref = (p.get('ref') || '').trim().slice(0, 40);
  const n = parseInt(p.get('count'), 10);
  if (ref) {
    const db = load();
    if (Number.isFinite(n) && n >= 0) db.invites[ref] = n; else delete db.invites[ref];
    save();
  }
  redirect(ctx.res, '/admin');
}));

on('POST', /^\/admin\/settings$/, requireAdmin(async (ctx) => {
  const p = new URLSearchParams(await readBody(ctx.req));
  const num = (k) => { const v = parseFloat(p.get(k)); return Number.isFinite(v) ? v : null; };
  const db = load();
  db.settings = { goalCompletion: num('goalCompletion'), goalOptIn: num('goalOptIn') };
  save();
  redirect(ctx.res, '/admin');
}));

on('POST', /^\/admin\/stories\/([\w-]+)\/toggle$/, requireAdmin((ctx, id) => {
  const db = load();
  const s = db.stories.find((x) => x.id === id);
  if (s) { s.status = s.status === 'published' ? 'hidden' : 'published'; save(); }
  redirect(ctx.res, '/admin');
}));

on('GET', /^\/admin\/export\.csv$/, requireAdmin((ctx) => {
  send(ctx.res, 200, toCsv(load()), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="stories.csv"', 'Cache-Control': 'no-store' });
}));

// --- 静的ファイル ---
const STATIC = path.join(__dirname, 'public');
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
on('GET', /^\/static\/([\w.-]+)$/, (ctx, name) => {
  const file = path.join(STATIC, name);
  fs.readFile(file, (err, buf) => {
    if (err) return send(ctx.res, 404, 'not found', 'text/plain');
    send(ctx.res, 200, buf, TYPES[path.extname(name)] || 'application/octet-stream', { 'Cache-Control': 'public, max-age=300' });
  });
});

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const cookies = parseCookies(req);
  const setCookies = [];
  let vid = cookies.vid;
  if (!vid || !/^[\w-]{10,40}$/.test(vid)) {
    vid = rand(12);
    setCookies.push(`vid=${vid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 86400}`);
  }
  // 招待リンク（/write?ref=経路名）の経路を覚えておく
  let ref = cookies.ref || null;
  const qref = url.searchParams.get('ref');
  if (qref) {
    ref = qref.trim().slice(0, 40);
    setCookies.push(`ref=${encodeURIComponent(ref)}; Path=/; SameSite=Lax; Max-Age=${90 * 86400}`);
  }
  const setCookie = (c) => { if (c) setCookies.push(c); if (setCookies.length) res.setHeader('Set-Cookie', setCookies); };
  setCookie();

  const ctx = { req, res, query: url.searchParams, vid, ref, setCookie, isAdmin: safeEq(cookies.adm, ADMIN_TOKEN) };
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.pattern);
    if (m) return r.handler(ctx, ...m.slice(1).map(decodeURIComponent));
  }
  send(res, 404, R.message('ページが見つかりません', 'URLを確認してください。'));
}

function createServer() {
  return http.createServer((req, res) => {
    Promise.resolve(handle(req, res)).catch((err) => {
      console.error(err);
      if (!res.headersSent) send(res, err.status || 500, R.message('エラーが発生しました', 'しばらくしてからもう一度お試しください。'));
      else res.end();
    });
  });
}

if (require.main === module) {
  createServer().listen(PORT, () => {
    console.log(`みらいの体験記: http://localhost:${PORT}`);
    console.log(`運営ダッシュボード: http://localhost:${PORT}/admin?token=${ADMIN_TOKEN}`);
    if (!process.env.ADMIN_TOKEN) console.log('（ADMIN_TOKEN を環境変数で指定すると、再起動しても同じURLを使えます）');
  });
}

module.exports = { createServer, ADMIN_TOKEN };
