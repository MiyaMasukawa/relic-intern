// Vercel でデータベースがないときは、デモモード（メモリ保存・サンプル入り）で一通り動くこと
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

test('Vercel でデータベースなし → デモモード', async () => {
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.ADMIN_TOKEN;
  process.env.VERCEL = '1';
  const handler = require('../api/index.js');
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  const go = async (p, opts = {}) => {
    const res = await fetch(base + p, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { res, text: await res.text() };
  };
  try {
    let r = await go('/');
    assert.equal(r.res.status, 200);
    assert.match(r.text, /デモ版です/);
    assert.equal((r.text.match(/人が読みました/g) || []).length, 3, 'サンプル3件が最初から入っている');

    const body = new URLSearchParams({
      penName: 'デモ', hometown: '愛媛県', schoolType: '公立・普通科', club: 'x', grades: '上のほう', worry: 'w', title: 'デモの体験記',
      currentJob: 'c', hsWorry: 'h', whyUniv: 'w', univLife: 'u', jobHunt: 'j', connection: 'c', message: 'm', major: '理学', jobType: 'j', industry: '教育', years: '1年未満',
    }).toString();
    r = await go('/write', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    assert.equal(r.res.status, 303);
    r = await go(r.res.headers.get('location'));
    assert.match(r.text, /人の高校生に<br>届きました/);

    await go('/admin?token=demo');
    r = await go('/admin');
    assert.equal(r.res.status, 200);
    assert.match(r.text, /最後まで書いた人<\/span><b>1</);

    r = await go('/static/style.css');
    assert.equal(r.res.status, 200);
  } finally {
    server.close();
  }
});
