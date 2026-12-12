// 依存ゼロのJSONファイル保存。検証用MVPなので1プロセス・1ファイルで十分。
const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');
let db = null;

function load() {
  if (db) return db;
  try {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    db = {};
  }
  db.stories ??= [];
  db.events ??= [];
  db.views ??= {}; // { storyId: { visitorId: firstViewedAt } }
  db.invites ??= {}; // { ref: 声をかけた人数 }
  db.settings ??= { goalCompletion: null, goalOptIn: null };
  return db;
}

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, FILE);
}

function reset() { db = null; }

module.exports = { load, save, reset, FILE };
