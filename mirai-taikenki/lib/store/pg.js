// 本番用の保存先：Postgres（Vercel の Storage から追加できる Neon を想定）。
// テーブルは初回アクセス時に自動で作る。
const { Pool } = require('pg');

const SCHEMA = `
create table if not exists stories (
  id text primary key,
  edit_token text not null unique,
  data jsonb not null,
  created_at bigint not null
);
create table if not exists events (
  id bigserial primary key,
  type text not null,
  vid text,
  ref text,
  story_id text,
  at bigint not null,
  extra jsonb
);
create index if not exists events_type_vid on events (type, vid);
create table if not exists views (
  story_id text not null,
  vid text not null,
  at bigint not null,
  primary key (story_id, vid)
);
create table if not exists kv (
  key text primary key,
  value jsonb not null
);`;

function create(url) {
  const local = /localhost|127\.0\.0\.1|host=\/|@\//.test(url);
  const pool = new Pool({ connectionString: url, max: 3, ssl: local ? false : { rejectUnauthorized: true } });
  // 待機中の接続が切れたときのエラーを拾う（拾わないと関数ごと落ちる）。次のクエリで自動的につなぎ直す。
  pool.on('error', (err) => console.error('[pg pool]', err.message));
  let ready = null;
  const init = () => (ready ??= pool.query(SCHEMA).catch((e) => { ready = null; throw e; }));
  const q = async (text, params) => { await init(); return (await pool.query(text, params)).rows; };

  const toStory = (r) => (r ? { ...r.data, id: r.id, editToken: r.edit_token, createdAt: Number(r.created_at) } : null);
  const toEvent = (r) => ({ ...(r.extra || {}), type: r.type, vid: r.vid, ref: r.ref, storyId: r.story_id ?? undefined, at: Number(r.at) });
  const body = (s) => { const { id, editToken, createdAt, ...rest } = s; return rest; };
  const kvGet = async (key, def) => { const r = await q('select value from kv where key = $1', [key]); return r[0] ? r[0].value : def; };
  const kvSet = (key, v) => q('insert into kv (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value', [key, JSON.stringify(v)]);

  const insertEvent = (e, once) => {
    const { type, vid, ref, storyId, at, ...extra } = e;
    const params = [type, vid, ref || null, storyId || null, at, Object.keys(extra).length ? JSON.stringify(extra) : null];
    return once
      ? q('insert into events (type, vid, ref, story_id, at, extra) select $1, $2, $3, $4, $5, $6 where not exists (select 1 from events where type = $1 and vid = $2)', params)
      : q('insert into events (type, vid, ref, story_id, at, extra) values ($1, $2, $3, $4, $5, $6)', params);
  };

  return {
    async listStories() { return (await q('select * from stories')).map(toStory); },
    async getStory(id) { return toStory((await q('select * from stories where id = $1', [id]))[0]); },
    async getStoryByToken(token) { return toStory((await q('select * from stories where edit_token = $1', [token]))[0]); },
    async createStory(s) { await q('insert into stories (id, edit_token, data, created_at) values ($1, $2, $3, $4)', [s.id, s.editToken, JSON.stringify(body(s)), s.createdAt]); },
    async updateStory(s) { await q('update stories set data = $2 where id = $1', [s.id, JSON.stringify(body(s))]); },
    async addEvent(e) { await insertEvent(e, false); },
    async addEventOnce(e) { await insertEvent(e, true); },
    async listEvents() { return (await q('select * from events order by id')).map(toEvent); },
    async addView(storyId, vid, at) { await q('insert into views (story_id, vid, at) values ($1, $2, $3) on conflict do nothing', [storyId, vid, at]); },
    async viewCounts() {
      const out = {};
      for (const r of await q('select story_id, count(*)::int as n from views group by story_id')) out[r.story_id] = r.n;
      return out;
    },
    async viewTimes(storyId) { return (await q('select at from views where story_id = $1', [storyId])).map((r) => Number(r.at)); },
    async getInvites() { return kvGet('invites', {}); },
    async setInvite(ref, n) {
      const inv = await kvGet('invites', {});
      if (n == null) delete inv[ref]; else inv[ref] = n;
      await kvSet('invites', inv);
    },
    async getSettings() { return kvGet('settings', { goalCompletion: null, goalOptIn: null }); },
    async setSettings(v) { await kvSet('settings', v); },
    async close() { await pool.end(); },
  };
}

module.exports = { create };
