const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// TEST_DATABASE_URL を指定すると Postgres で、指定しなければ JSON ファイルで同じテストを流す
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else process.env.DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mirai-')), 'db.json');
process.env.ADMIN_TOKEN = 'admintoken-for-test';
const { createServer } = require('../server');
const { getStore } = require('../lib/store');

let base, server;
test.before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server.close(); const st = getStore(); if (st.close) await st.close(); });

// Cookieを覚えるだけの簡易ブラウザ
function browser() {
  const jar = {};
  return async (p, opts = {}) => {
    const res = await fetch(base + p, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { res, text: await res.text() };
  };
}
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

const valid = {
  penName: 'テスト太郎', realName: '山田太郎', company: '株式会社サンプル', email: 'a@example.com',
  hometown: '愛媛県', schoolType: '公立・普通科', club: 'サッカー部', grades: '真ん中くらい', worry: 'やりたいことがない',
  title: '<script>alert(1)</script>のタイトル', currentJob: '営業', hsWorry: '迷い', whyUniv: '理由', univLife: '大学', jobHunt: '就活', connection: 'つながり', message: 'メッセージ',
  major: '経済・経営・商', jobType: '営業', industry: 'メーカー', years: '3〜5年', offerOptIn: 'on',
};

test('書き手の登録から、読まれた数・運営の集計まで', async () => {
  const writer = browser();
  let r = await writer('/write?ref=大学の同期');
  assert.equal(r.res.status, 200);
  await writer('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"type":"form_start"}' });

  // 入力エラー：必須の抜けと、公開するのに本名が空
  r = await writer('/write', form({ ...valid, title: '', realName: '', showRealName: 'on' }));
  assert.equal(r.res.status, 422);
  assert.match(r.text, /本名を公開する場合は入力してください/);
  assert.match(r.text, /テスト太郎/, '入力した内容が残っている');

  r = await writer('/write', form(valid));
  assert.equal(r.res.status, 303);
  const myUrl = r.res.headers.get('location').replace(/\?.*/, '');
  r = await writer(myUrl);
  assert.match(r.text, /<span class="big">0<\/span>/);
  const storyUrl = r.text.match(/href="(\/stories\/[\w-]+)"/)[1];

  // 公開ページ：本名・勤務先は出ない。HTMLはエスケープされる
  const student = browser();
  r = await student(storyUrl);
  assert.equal(r.res.status, 200);
  assert.doesNotMatch(r.text, /山田太郎|株式会社サンプル|a@example.com/);
  assert.doesNotMatch(r.text, /<script>alert/);
  await student(storyUrl); // 同じ人の2回目は数えない
  await writer(storyUrl); // 本人の閲覧は数えない
  await browser()(storyUrl);

  r = await writer(myUrl);
  assert.match(r.text, /<span class="big">2<\/span>/);

  // 編集：勤務先を公開に
  r = await writer(myUrl + '/edit', form({ ...valid, showCompany: 'on' }));
  assert.equal(r.res.status, 303);
  r = await student(storyUrl);
  assert.match(r.text, /株式会社サンプル/);

  // 他人のトークンでは編集できない
  r = await student('/my/wrongtoken/edit');
  assert.equal(r.res.status, 404);

  // 運営画面
  const admin = browser();
  r = await admin('/admin');
  assert.equal(r.res.status, 403);
  await admin('/admin?token=admintoken-for-test');
  await admin('/admin/invites', form({ ref: '大学の同期', count: '4' }));
  r = await admin('/admin');
  assert.equal(r.res.status, 200);
  assert.match(r.text, /完了率（声をかけた人のうち）<\/span><b>25%/);
  assert.match(r.text, /オファー希望率（書いた人のうち）<\/span><b>100%/);
  assert.match(r.text, /<td>大学の同期<\/td>/);

  // サンプル投入：一覧に出るが、集計には入らない
  await admin('/admin/samples', form({}));
  await admin('/admin/samples', form({}));
  r = await student('/');
  assert.equal((r.text.match(/人が読みました/g) || []).length, 4);
  r = await admin('/admin');
  assert.match(r.text, /最後まで書いた人<\/span><b>1</);

  // 運営が非公開にすると、高校生からは見えない
  const id = storyUrl.split('/').pop();
  await admin(`/admin/stories/${id}/toggle`, form({}));
  r = await student(storyUrl);
  assert.equal(r.res.status, 404);

  r = await admin('/admin/export.csv');
  assert.match(r.text, /山田太郎/);
  assert.match(r.res.headers.get('content-type'), /text\/csv/);
});
