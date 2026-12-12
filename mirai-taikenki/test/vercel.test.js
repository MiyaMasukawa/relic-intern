// Vercel 上でデータベースをつなぎ忘れたときに、分かりやすい案内が出ること
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');

test('Vercel でデータベースが未設定なら案内を出す', async () => {
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  process.env.VERCEL = '1';
  const handler = require('../api/index.js');
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(base + '/');
    assert.equal(res.status, 503);
    assert.match(await res.text(), /Neon/);
    res = await fetch(base + '/static/style.css');
    assert.equal(res.status, 200);
  } finally {
    server.close();
  }
});
