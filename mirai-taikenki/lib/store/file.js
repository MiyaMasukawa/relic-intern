// 手元で試すための保存先：JSONファイル1つ（1プロセス前提）。
// file に null を渡すと、ファイルに書かずメモリだけで持つ（デモモード用）。
const fs = require('fs');
const path = require('path');

function create(file) {
  if (file === undefined) file = path.join(__dirname, '..', '..', 'data', 'db.json');
  let db = null;
  function load() {
    if (db) return db;
    db = {};
    if (file) {
      try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    db.stories ??= []; db.events ??= []; db.views ??= {}; db.invites ??= {};
    db.settings ??= { goalCompletion: null, goalOptIn: null };
    return db;
  }
  function save() {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 1));
    fs.renameSync(file + '.tmp', file);
  }
  const copy = (s) => (s ? { ...s } : null);

  return {
    async listStories() { return load().stories.map(copy); },
    async getStory(id) { return copy(load().stories.find((s) => s.id === id)); },
    async getStoryByToken(token) { return copy(load().stories.find((s) => s.editToken === token)); },
    async createStory(s) { load().stories.push({ ...s }); save(); },
    async updateStory(s) {
      const d = load();
      const i = d.stories.findIndex((x) => x.id === s.id);
      if (i >= 0) { d.stories[i] = { ...s }; save(); }
    },
    async addEvent(e) { load().events.push(e); save(); },
    async addEventOnce(e) {
      const d = load();
      if (d.events.some((x) => x.type === e.type && x.vid === e.vid)) return;
      d.events.push(e); save();
    },
    async listEvents() { return load().events.slice(); },
    async addView(storyId, vid, at) {
      const d = load();
      d.views[storyId] ??= {};
      if (!d.views[storyId][vid]) { d.views[storyId][vid] = at; save(); }
    },
    async viewCounts() {
      const out = {};
      for (const [id, m] of Object.entries(load().views)) out[id] = Object.keys(m).length;
      return out;
    },
    async viewTimes(storyId) { return Object.values(load().views[storyId] || {}); },
    async getInvites() { return { ...load().invites }; },
    async setInvite(ref, n) {
      const d = load();
      if (n == null) delete d.invites[ref]; else d.invites[ref] = n;
      save();
    },
    async getSettings() { return { ...load().settings }; },
    async setSettings(v) { load().settings = { ...v }; save(); },
  };
}

module.exports = { create };
