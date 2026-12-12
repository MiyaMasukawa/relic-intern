// データの保存先を選ぶ。
// DATABASE_URL（または POSTGRES_URL）があれば Postgres（Vercel + Neon 用）、なければ data/db.json（手元で試す用）。
let store = null;

function getStore() {
  if (store) return store;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    store = require('./pg').create(url);
  } else if (process.env.VERCEL) {
    // Vercel ではファイルに書いたデータが消えるので、ファイル保存は使わせない
    throw Object.assign(new Error('DATABASE_URL is not set'), { code: 'NO_DATABASE' });
  } else {
    store = require('./file').create(process.env.DATA_FILE);
  }
  return store;
}

module.exports = { getStore };
