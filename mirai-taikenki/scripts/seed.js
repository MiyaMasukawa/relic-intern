// サンプル体験記を入れる。DATABASE_URL を指定すると、そのデータベースに入れる。
const { getStore } = require('../lib/store');
const { addSamples } = require('../lib/samples');

(async () => {
  const store = getStore();
  const n = await addSamples(store);
  console.log(n ? `サンプル体験記を${n}件追加しました。` : 'サンプルはすでに入っています。');
  if (store.close) await store.close();
})().catch((e) => { console.error(e); process.exit(1); });
