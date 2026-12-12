const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getStore } = require('./lib/store');
const { addSamples } = require('./lib/samples');
const { FIELDS, validate } = require('./lib/fields');
const R = require('./lib/render');

const PORT = Number(process.env.PORT) || 3000;
// 運営画面に入るための合言葉。
// - 環境変数 ADMIN_TOKEN があればそれを使う
// - デモモード（データベースなし）なら「demo」
// - 本番（データベースあり）で未設定なら運営画面は開けない。手元では毎回ランダムに作る
const IS_DEMO = !process.env.DATABASE_URL && !process.env.POSTGRES_URL && (!!process.env.VERCEL || process.env.DEMO_MODE === '1');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || (IS_DEMO ? 'demo' : process.env.VERCEL ? null : crypto.randomBytes(12).toString('base64url'));
const DAY = 24 * 60 * 60 * 1000;
const ALLOWED_CLIENT_EVENTS = new Set(['form_start']);

const rand = (n) => crypto.randomBytes(n).toString('base64url');
const safeEq = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* 壊れたCookieは無視 */ }
    }
  }
  return out;
}

function readBody(req, limit = 200 * 1024) {
  // Vercel の req.body は触らない（JSONが壊れていると例外を投げるため）。本文はストリームから読む。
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
const event = (type, ctx, extra = {}) => ({ type, vid: ctx.vid, ref: ctx.ref || null, at: Date.now(), ...extra });
const counter = (counts) => (id) => counts[id] || 0;
const storyValues = (s) => Object.fromEntries(FIELDS.map((f) => [f.key, s[f.key]]));

function metrics({ stories, events, counts, invites }) {
  const real = stories.filter((s) => !s.sample);
  const uniq = (type, pred = () => true) => new Set(events.filter((e) => e.type === type && pred(e)).map((e) => e.vid)).size;
  const daysOpened = (s) => new Set(events.filter((e) => e.type === 'my_view' && e.storyId === s.id).map((e) => new Date(e.at + 9 * 3600e3).toISOString().slice(0, 10))).size;

  const m = {
    invited: Object.values(invites).reduce((a, b) => a + b, 0),
    viewed: uniq('form_view'),
    started: uniq('form_start'),
    submitted: real.length,
    optIn: real.filter((s) => s.offerOptIn).length,
    showRealName: real.filter((s) => s.showRealName).length,
    companyFilled: real.filter((s) => s.company).length,
    showCompany: real.filter((s) => s.showCompany).length,
    optInShowCompany: real.filter((s) => s.offerOptIn && s.showCompany).length,
    storiesRead: real.filter((s) => counts[s.id] > 0).length,
    returned: real.filter((s) => daysOpened(s) >= 2).length,
    edited: real.filter((s) => s.updatedAt > s.createdAt).length,
  };

  const refs = new Set([...Object.keys(invites), ...events.filter((e) => e.type === 'form_view').map((e) => e.ref || '（なし）'), ...real.map((s) => s.ref || '（なし）')]);
  const rows = [...refs].sort().map((ref) => {
    const match = (e) => (e.ref || '（なし）') === ref;
    const subs = real.filter(match);
    return { ref, invited: invites[ref], viewed: uniq('form_view', match), started: uniq('form_start', match), submitted: subs.length, optIn: subs.filter((s) => s.offerOptIn).length };
  });
  return { m, rows };
}

function toCsv(stories, counts) {
  const cols = ['id', 'createdAt', 'updatedAt', 'status', 'sample', 'ref', ...FIELDS.map((f) => f.key), 'views'];
  const cell = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@]/.test(s)) s = "'" + s; // 表計算ソフトの数式として実行されないように
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const lines = [cols.join(',')];
  for (const s of stories) {
    const row = { ...s, createdAt: new Date(s.createdAt).toISOString(), updatedAt: new Date(s.updatedAt).toISOString(), views: counts[s.id] || 0 };
    lines.push(cols.map((c) => cell(row[c])).join(','));
  }
  return '﻿' + lines.join('\r\n');
}

// --- ルーティング ---
const routes = [];
const on = (method, pattern, handler) => routes.push({ method, pattern, handler });

on('GET', /^\/$/, async (ctx) => {
  const filter = { industry: ctx.query.get('industry') || '', major: ctx.query.get('major') || '' };
  const [all, counts] = await Promise.all([ctx.store.listStories(), ctx.store.viewCounts()]);
  const stories = all
    .filter((s) => s.status === 'published' && (!filter.industry || s.industry === filter.industry) && (!filter.major || s.major === filter.major))
    .sort((a, b) => b.createdAt - a.createdAt);
  send(ctx.res, 200, R.home({ stories, viewCount: counter(counts), filter }));
});

on('GET', /^\/stories\/([\w-]+)$/, async (ctx, id) => {
  const s = await ctx.store.getStory(id);
  if (!s || (s.status !== 'published' && !ctx.isAdmin)) return send(ctx.res, 404, R.message('見つかりません', 'この体験記は公開されていないか、削除されました。'));
  // 「読まれた数」：同じ人は1回だけ。書いた本人と運営の閲覧は数えない。
  if (ctx.vid !== s.authorVid && !ctx.isAdmin) await ctx.store.addView(id, ctx.vid, Date.now());
  const times = await ctx.store.viewTimes(id);
  send(ctx.res, 200, R.story({ s, views: times.length }));
});

on('GET', /^\/write$/, async (ctx) => {
  await ctx.store.addEvent(event('form_view', ctx));
  send(ctx.res, 200, R.writeForm({}));
});

on('POST', /^\/write$/, async (ctx) => {
  const { values, errors } = validate(new URLSearchParams(await readBody(ctx.req)));
  if (Object.keys(errors).length) return send(ctx.res, 422, R.writeForm({ values, errors }));
  const now = Date.now();
  const s = { id: rand(6), editToken: rand(24), ...values, ref: ctx.ref || null, authorVid: ctx.vid, status: 'published', sample: false, createdAt: now, updatedAt: now };
  await ctx.store.createStory(s);
  await ctx.store.addEvent(event('submitted', ctx, { storyId: s.id, offerOptIn: s.offerOptIn }));
  redirect(ctx.res, `/my/${s.editToken}?new=1`);
});

const notMine = (ctx) => send(ctx.res, 404, R.message('見つかりません', 'URLが正しいか確認してください。'));

on('GET', /^\/my\/([\w-]+)$/, async (ctx, token) => {
  const s = await ctx.store.getStoryByToken(token);
  if (!s) return notMine(ctx);
  await ctx.store.addEvent(event('my_view', ctx, { storyId: s.id }));
  const seen = await ctx.store.viewTimes(s.id);
  send(ctx.res, 200, R.myPage({
    s, views: seen.length, views7: seen.filter((t) => t > Date.now() - 7 * DAY).length,
    baseUrl: `${ctx.proto}://${ctx.req.headers.host || `localhost:${PORT}`}`,
    justCreated: ctx.query.has('new'), justSaved: ctx.query.has('saved'),
  }), undefined, { 'Cache-Control': 'no-store' });
});

on('GET', /^\/my\/([\w-]+)\/edit$/, async (ctx, token) => {
  const s = await ctx.store.getStoryByToken(token);
  if (!s) return notMine(ctx);
  send(ctx.res, 200, R.writeForm({ values: storyValues(s), mode: 'edit', action: `/my/${token}/edit` }), undefined, { 'Cache-Control': 'no-store' });
});

on('POST', /^\/my\/([\w-]+)\/edit$/, async (ctx, token) => {
  const s = await ctx.store.getStoryByToken(token);
  if (!s) return notMine(ctx);
  const { values, errors } = validate(new URLSearchParams(await readBody(ctx.req)));
  if (Object.keys(errors).length) return send(ctx.res, 422, R.writeForm({ values, errors, mode: 'edit', action: `/my/${token}/edit` }));
  const offerChanged = s.offerOptIn !== values.offerOptIn;
  await ctx.store.updateStory({ ...s, ...values, updatedAt: Date.now() });
  await ctx.store.addEvent(event('edited', ctx, { storyId: s.id, ...(offerChanged ? { offerOptIn: values.offerOptIn } : {}) }));
  redirect(ctx.res, `/my/${token}?saved=1`);
});

on('POST', /^\/api\/events$/, async (ctx) => {
  let body = {};
  try { body = JSON.parse(await readBody(ctx.req, 2048)); } catch { /* 無視 */ }
  if (ALLOWED_CLIENT_EVENTS.has(body.type)) await ctx.store.addEventOnce(event(body.type, ctx));
  send(ctx.res, 204, '');
});

// --- 運営 ---
const requireAdmin = (fn) => (ctx, ...args) => {
  if (ctx.isAdmin) return fn(ctx, ...args);
  const text = ADMIN_TOKEN ? '運営用のURL（/admin?token=…）から開いてください。' : '環境変数 ADMIN_TOKEN が設定されていません。Vercel の Settings → Environment Variables で設定してから、もう一度デプロイしてください。';
  return send(ctx.res, 403, R.message('権限がありません', text, ''));
};

on('GET', /^\/admin$/, async (ctx) => {
  const t = ctx.query.get('token');
  if (t && safeEq(t, ADMIN_TOKEN)) {
    ctx.setCookie(`adm=${encodeURIComponent(ADMIN_TOKEN)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${30 * 86400}${ctx.secure}`);
    return redirect(ctx.res, '/admin');
  }
  return requireAdmin(async () => {
    const [stories, events, counts, invites, settings] = await Promise.all([
      ctx.store.listStories(), ctx.store.listEvents(), ctx.store.viewCounts(), ctx.store.getInvites(), ctx.store.getSettings(),
    ]);
    const { m, rows } = metrics({ stories, events, counts, invites });
    stories.sort((a, b) => b.createdAt - a.createdAt);
    send(ctx.res, 200, R.admin({ m, rows, stories, viewCount: counter(counts), settings }), undefined, { 'Cache-Control': 'no-store' });
  })(ctx);
});

on('POST', /^\/admin\/invites$/, requireAdmin(async (ctx) => {
  const p = new URLSearchParams(await readBody(ctx.req));
  const ref = (p.get('ref') || '').trim().slice(0, 40);
  const n = parseInt(p.get('count'), 10);
  if (ref) await ctx.store.setInvite(ref, Number.isFinite(n) && n >= 0 ? n : null);
  redirect(ctx.res, '/admin');
}));

on('POST', /^\/admin\/settings$/, requireAdmin(async (ctx) => {
  const p = new URLSearchParams(await readBody(ctx.req));
  const num = (k) => { const v = parseFloat(p.get(k)); return Number.isFinite(v) ? v : null; };
  await ctx.store.setSettings({ goalCompletion: num('goalCompletion'), goalOptIn: num('goalOptIn') });
  redirect(ctx.res, '/admin');
}));

on('POST', /^\/admin\/samples$/, requireAdmin(async (ctx) => {
  await addSamples(ctx.store);
  redirect(ctx.res, '/admin');
}));

on('POST', /^\/admin\/stories\/([\w-]+)\/toggle$/, requireAdmin(async (ctx, id) => {
  const s = await ctx.store.getStory(id);
  if (s) await ctx.store.updateStory({ ...s, status: s.status === 'published' ? 'hidden' : 'published' });
  redirect(ctx.res, '/admin');
}));

on('GET', /^\/admin\/export\.csv$/, requireAdmin(async (ctx) => {
  const [stories, counts] = await Promise.all([ctx.store.listStories(), ctx.store.viewCounts()]);
  stories.sort((a, b) => a.createdAt - b.createdAt);
  send(ctx.res, 200, toCsv(stories, counts), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="stories.csv"', 'Cache-Control': 'no-store' });
}));

// --- 静的ファイル（手元用。Vercel では public/ が直接配信されるのでここには来ない） ---
const STATIC = path.join(__dirname, 'public');
const STATIC_FILES = { 'style.css': 'text/css; charset=utf-8', 'form.js': 'text/javascript; charset=utf-8', 'clear-draft.js': 'text/javascript; charset=utf-8' };
function serveStatic(res, name) {
  fs.readFile(path.join(STATIC, name), (err, buf) => {
    if (err) return send(res, 404, 'not found', 'text/plain');
    send(res, 200, buf, STATIC_FILES[name], { 'Cache-Control': 'public, max-age=31536000, immutable' });
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const name = url.pathname.slice(1);
  if (req.method === 'GET' && Object.hasOwn(STATIC_FILES, name)) return serveStatic(res, name);

  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0];
  const secure = proto === 'https' ? '; Secure' : '';
  const cookies = parseCookies(req);
  const setCookies = [];
  let vid = cookies.vid;
  if (!vid || !/^[\w-]{10,40}$/.test(vid)) {
    vid = rand(12);
    setCookies.push(`vid=${vid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 86400}${secure}`);
  }
  // 招待リンク（/write?ref=経路名）の経路を覚えておく
  let ref = cookies.ref || null;
  const qref = url.searchParams.get('ref');
  if (qref) {
    ref = qref.trim().slice(0, 40);
    setCookies.push(`ref=${encodeURIComponent(ref)}; Path=/; SameSite=Lax; Max-Age=${90 * 86400}${secure}`);
  }
  const setCookie = (c) => { if (c) setCookies.push(c); if (setCookies.length) res.setHeader('Set-Cookie', setCookies); };
  setCookie();

  const store = getStore();
  if (store.ready) await store.ready;
  R.setDemo(store.mode === 'demo');

  const ctx = { req, res, query: url.searchParams, vid, ref, proto, secure, setCookie, store, isAdmin: !!ADMIN_TOKEN && safeEq(cookies.adm, ADMIN_TOKEN) };
  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.pattern);
    if (m) return r.handler(ctx, ...m.slice(1).map(decodeURIComponent));
  }
  send(res, 404, R.message('ページが見つかりません', 'URLを確認してください。'));
}

// Vercel と手元のサーバーの両方から使う入口
function handler(req, res) {
  return Promise.resolve()
    .then(() => handle(req, res))
    .catch((err) => {
      console.error(err);
      if (!res.headersSent) send(res, err.status || 500, R.message('エラーが発生しました', 'しばらくしてからもう一度お試しください。'));
      else res.end();
    });
}

const createServer = () => http.createServer(handler);

if (require.main === module) {
  createServer().listen(PORT, () => {
    const db = process.env.DATABASE_URL || process.env.POSTGRES_URL ? 'Postgres' : IS_DEMO ? 'メモリ（デモモード）' : 'data/db.json';
    console.log(`みらいの体験記: http://localhost:${PORT}（保存先：${db}）`);
    console.log(`運営ダッシュボード: http://localhost:${PORT}/admin?token=${ADMIN_TOKEN}`);
    if (!process.env.ADMIN_TOKEN) console.log('（ADMIN_TOKEN を環境変数で指定すると、再起動しても同じURLを使えます）');
  });
}

// 関数そのものを書き出す（Vercel がどちらのファイルを入口にしても動くように）
module.exports = handler;
module.exports.handler = handler;
module.exports.createServer = createServer;
