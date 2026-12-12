// データの保存先を選ぶ。
// - DATABASE_URL（または POSTGRES_URL）がある → Postgres（本番用）
// - Vercel 上でデータベースがない → デモモード（メモリだけ。サンプル入りで始まり、しばらくすると消える）
// - 手元 → data/db.json（DEMO_MODE=1 を付けると手元でもデモモード）
let store = null;

function getStore() {
  if (store) return store;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    store = require('./pg').create(url);
    store.mode = 'pg';
  } else if (process.env.VERCEL || process.env.DEMO_MODE === '1') {
    store = require('./file').create(null);
    store.mode = 'demo';
    store.ready = require('../samples').addSamples(store);
  } else {
    store = require('./file').create(process.env.DATA_FILE);
    store.mode = 'file';
  }
  return store;
}

module.exports = { getStore };
