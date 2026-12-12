const { FIELDS, SECTIONS, INDUSTRIES, MAJORS, displayName } = require('./fields');

// --- 安全なHTML組み立て（埋め込む値は自動でエスケープ） ---
class Raw { constructor(s) { this.s = s; } }
const raw = (s) => new Raw(s);
function esc(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(esc).join('');
  if (v == null || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function html(strings, ...vals) {
  return raw(strings.reduce((a, s, i) => a + s + (i < vals.length ? esc(vals[i]) : ''), ''));
}

const SITE = 'みらいの体験記';
let demo = false;
const setDemo = (v) => { demo = !!v; };
const fmtDate = (t) => new Date(t).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 + '%' : '—');

function layout({ title, body, nav = 'student', scripts = [] }) {
  return '<!doctype html>' + html`<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title ? title + ' | ' : ''}${SITE}</title>
<link rel="stylesheet" href="/static/style.css">
</head><body>
<header class="site"><div class="wrap">
  <a class="logo" href="/">${SITE}</a>
  <nav>
    <a href="/" class="${nav === 'student' ? 'on' : ''}">体験記を読む<small>高校生の方</small></a>
    <a href="/write" class="${nav === 'writer' ? 'on' : ''}">体験記を書く<small>社会人の方</small></a>
  </nav>
</div></header>
${demo ? html`<div class="demo-bar">デモ版です。入力した内容は一時的にしか保存されず、しばらくすると消えます。本名や勤務先など本当の情報は入れないでください。</div>` : ''}
<main class="wrap">${body}</main>
<footer class="site"><div class="wrap">${SITE} — 合格体験記の「将来の目標」版</div></footer>
${scripts.map((s) => html`<script src="${s}"></script>`)}
</body></html>`.s;
}

// --- 高校生向け：一覧 ---
function home({ stories, viewCount, filter }) {
  const opt = (list, cur) => list.map((o) => html`<option ${o === cur ? raw('selected') : ''}>${o}</option>`);
  const body = html`
<section class="hero">
  <h1>「何を学びたいか」が決まらないなら、<br>先に「なりたい大人」を探してみよう。</h1>
  <p>社会人の先輩が、高校生のときの迷いから、大学選び・大学生活・就活・今の仕事までを書いた体験記です。<br>気になる仕事が見つかったら、その人がどんな大学・学部を選んだのかをたどってみてください。</p>
</section>
<form class="filter" method="get" action="/">
  <label>仕事の業界 <select name="industry"><option value="">すべて</option>${opt(INDUSTRIES, filter.industry)}</select></label>
  <label>大学で学んだ分野 <select name="major"><option value="">すべて</option>${opt(MAJORS, filter.major)}</select></label>
  <button>しぼりこむ</button>
  ${filter.industry || filter.major ? html`<a href="/">条件をクリア</a>` : ''}
</form>
${stories.length === 0
    ? html`<p class="empty">まだ体験記がありません。${filter.industry || filter.major ? '条件を変えてみてください。' : ''}</p>`
    : html`<ul class="cards">${stories.map((s) => html`
  <li><a class="card" href="/stories/${s.id}">
    <span class="job">${s.jobType}<small>${s.industry}・${s.years}</small></span>
    <strong class="title">${s.title}</strong>
    <span class="worry">高校時代の悩み：「${s.worry}」</span>
    <span class="meta">${s.hometown}・${s.schoolType}　／　大学：${s.major}</span>
    <span class="reads">${viewCount(s.id)}人が読みました</span>
  </a></li>`)}</ul>`}`;
  return layout({ title: '体験記を読む', body });
}

// --- 高校生向け：体験記ページ ---
function story({ s, views }) {
  const sec = (key) => {
    const f = FIELDS.find((x) => x.key === key);
    return html`<section class="part ${key}"><h2>${f.label}</h2><div class="text">${s[key]}</div></section>`;
  };
  const body = html`
<article class="story">
  <p class="back"><a href="/">← 体験記の一覧へ</a></p>
  <p class="job-tag">${s.jobType}　${s.industry}・${s.years}</p>
  <h1>${s.title}</h1>
  <p class="byline">${displayName(s)}${s.showCompany && s.company ? html`（${s.company}）` : ''}　${fmtDate(s.createdAt)}　・　${views}人が読みました</p>
  <dl class="profile">
    <div><dt>出身地</dt><dd>${s.hometown}</dd></div>
    <div><dt>高校</dt><dd>${s.schoolType}</dd></div>
    <div><dt>部活</dt><dd>${s.club}</dd></div>
    <div><dt>成績</dt><dd>${s.grades}</dd></div>
    <div><dt>大学で学んだ分野</dt><dd>${s.major}</dd></div>
    <div class="wide"><dt>高校時代の悩み</dt><dd>${s.worry}</dd></div>
  </dl>
  ${['currentJob', 'hsWorry', 'whyUniv', 'univLife', 'jobHunt', 'connection'].map(sec)}
  <section class="part message"><h2>高校生の自分に言いたいこと</h2><div class="text">${s.message}</div></section>
  <p class="back"><a href="/?industry=${encodeURIComponent(s.industry)}">同じ業界の体験記を見る</a>　<a href="/?major=${encodeURIComponent(s.major)}">同じ分野を学んだ人の体験記を見る</a></p>
</article>`;
  return layout({ title: s.title, body });
}

// --- 社会人向け：登録・編集フォーム ---
function field(f, values, errors) {
  const v = values[f.key];
  const err = errors[f.key] ? html`<p class="err">${errors[f.key]}</p>` : '';
  const help = f.help ? html`<p class="help">${f.help}</p>` : '';
  const req = f.required ? html`<span class="req">必須</span>` : html`<span class="opt">任意</span>`;
  const id = 'f_' + f.key;
  if (f.type === 'checkbox') {
    return html`<div class="field check ${errors[f.key] ? 'has-err' : ''}"><label><input type="checkbox" name="${f.key}" id="${id}" ${v ? raw('checked') : ''}> ${f.label}</label>${help}${err}</div>`;
  }
  let input;
  if (f.type === 'textarea') {
    input = html`<textarea name="${f.key}" id="${id}" rows="${f.rows || 4}" maxlength="${f.max}" data-max="${f.max}" ${f.required ? raw('required') : ''} placeholder="${f.placeholder || ''}">${v || ''}</textarea><p class="count"></p>`;
  } else if (f.type === 'select') {
    input = html`<select name="${f.key}" id="${id}" ${f.required ? raw('required') : ''}><option value="">選んでください</option>${f.options.map((o) => html`<option ${o === v ? raw('selected') : ''}>${o}</option>`)}</select>`;
  } else {
    input = html`<input type="${f.type}" name="${f.key}" id="${id}" value="${v || ''}" maxlength="${f.max}" ${f.required ? raw('required') : ''} placeholder="${f.placeholder || ''}">`;
  }
  return html`<div class="field ${errors[f.key] ? 'has-err' : ''}"><label for="${id}">${f.label} ${req}</label>${help}${input}${err}</div>`;
}

function writeForm({ values = {}, errors = {}, mode = 'new', action = '/write' }) {
  const hasErr = Object.keys(errors).length > 0;
  const body = html`
${mode === 'new' ? html`
<section class="hero writer">
  <h1>あなたの道のりを、<br>進路に迷う高校生に届けてください。</h1>
  <p>「高校生のとき → 大学選び → 大学生活 → 就活 → 今の仕事」を、高校生向けに書く体験記です。<br>自分のキャリアを振り返るきっかけにもなります。</p>
  <ul class="points">
    <li><b>名前も勤務先も出さずに公開できます。</b>表示はペンネームだけ、が初期設定です。</li>
    <li><b>何人の高校生に読まれたか</b>が、あなた専用のページで分かります。</li>
    <li>所要時間の目安は20〜30分。<b>書きかけはこの端末に自動保存</b>されます。</li>
  </ul>
</section>` : html`<h1>体験記を編集する</h1>`}
${hasErr ? html`<p class="alert">入力内容に確認が必要な項目があります（赤字の項目）。</p>` : ''}
<form method="post" action="${action}" class="write" id="writeForm" data-mode="${mode}" novalidate>
  ${SECTIONS.map((sec, i) => html`
  <fieldset><legend><span class="num">${i + 1}</span>${sec.title}</legend>
    ${sec.lead ? html`<p class="lead">${sec.lead}</p>` : ''}
    ${FIELDS.filter((f) => f.section === sec.key).map((f) => field(f, values, errors))}
  </fieldset>`)}
  <div class="submit">
    <p class="draft-status" id="draftStatus"></p>
    <button type="submit">${mode === 'new' ? '体験記を公開する' : '変更を保存する'}</button>
  </div>
</form>`;
  return layout({ title: mode === 'new' ? '体験記を書く' : '体験記を編集', body, nav: 'writer', scripts: ['/static/form.js'] });
}

// --- 社会人向け：マイページ（ログインの代わりに秘密のURL） ---
function myPage({ s, views, views7, baseUrl, justCreated, justSaved }) {
  const myUrl = `${baseUrl}/my/${s.editToken}`;
  const body = html`
${justCreated ? html`<p class="notice">体験記を公開しました。ありがとうございます！</p>` : ''}
${justSaved ? html`<p class="notice">変更を保存しました。</p>` : ''}
<h1>あなたの体験記</h1>
<div class="reach">
  <div><span class="big">${views}</span><span>人の高校生に届きました</span></div>
  <div><span class="mid">${views7}</span><span>人（この7日間）</span></div>
</div>
<p class="help">同じ人が何度読んでも1人と数えます。あなた自身の閲覧は数えません。</p>
<dl class="mine">
  <div><dt>タイトル</dt><dd><a href="/stories/${s.id}">${s.title}</a></dd></div>
  <div><dt>表示される名前</dt><dd>${displayName(s)}${s.showCompany && s.company ? html`（${s.company}）` : '　※勤務先は非公開'}</dd></div>
  <div><dt>公開状態</dt><dd>${s.status === 'published' ? '公開中' : '非公開（運営が一時的に非公開にしています）'}</dd></div>
  <div><dt>オファーの受け取り</dt><dd>${s.offerOptIn ? '希望する' : '希望しない'}</dd></div>
</dl>
<p><a class="btn" href="/my/${s.editToken}/edit">体験記を編集する</a></p>
<div class="keep">
  <h2>このページのURLを保存してください</h2>
  <p>このURLが、あなた専用のマイページへの入り口です（ログインはありません）。ブックマークするか、自分宛てにメモしておいてください。他の人には教えないでください。</p>
  <input readonly value="${myUrl}" onclick="this.select()">
</div>`;
  return layout({ title: 'マイページ', body, nav: 'writer', scripts: justCreated ? ['/static/clear-draft.js'] : [] });
}

// --- 運営向け：検証ダッシュボード ---
function admin({ m, rows, stories, viewCount, settings }) {
  const goal = (val, g) => (g == null ? '' : html`<small class="${parseFloat(val) >= g ? 'ok' : 'ng'}">目標 ${g}%</small>`);
  const body = html`
<h1>検証ダッシュボード</h1>
<p class="help">検証したいこと：社会人が、高校生向けの体験記と経歴を登録してくれるか。（サンプルの体験記は集計から除いています）</p>
<div class="kpis">
  <div><span>声をかけた人数</span><b>${m.invited || '—'}</b><small>下の表で入力</small></div>
  <div><span>フォームを開いた人</span><b>${m.viewed}</b></div>
  <div><span>書き始めた人</span><b>${m.started}</b></div>
  <div><span>最後まで書いた人</span><b>${m.submitted}</b></div>
  <div class="hl"><span>完了率（声をかけた人のうち）</span><b>${pct(m.submitted, m.invited)}</b>${goal(pct(m.submitted, m.invited), settings.goalCompletion)}<small>開いた人のうち ${pct(m.submitted, m.viewed)}</small></div>
  <div class="hl"><span>オファー希望率（書いた人のうち）</span><b>${pct(m.optIn, m.submitted)}</b>${goal(pct(m.optIn, m.submitted), settings.goalOptIn)}<small>${m.optIn}人</small></div>
</div>
<h2>「会社にばれる不安」の手がかり</h2>
<div class="kpis small">
  <div><span>本名を公開した人</span><b>${pct(m.showRealName, m.submitted)}</b><small>${m.showRealName}人</small></div>
  <div><span>勤務先を入力した人</span><b>${pct(m.companyFilled, m.submitted)}</b><small>${m.companyFilled}人</small></div>
  <div><span>勤務先を公開した人</span><b>${pct(m.showCompany, m.submitted)}</b><small>${m.showCompany}人</small></div>
  <div><span>オファー希望者のうち勤務先を公開</span><b>${pct(m.optInShowCompany, m.optIn)}</b></div>
</div>
<h2>「高校生に届いた」実感の手がかり</h2>
<div class="kpis small">
  <div><span>1人以上に読まれた体験記</span><b>${m.storiesRead} / ${m.submitted}</b></div>
  <div><span>マイページを2日以上開いた人</span><b>${pct(m.returned, m.submitted)}</b><small>${m.returned}人</small></div>
  <div><span>公開後に編集した人</span><b>${pct(m.edited, m.submitted)}</b><small>${m.edited}人</small></div>
</div>

<h2>声かけ経路（招待リンク）ごとの結果</h2>
<p class="help">声をかけるときは <code>/write?ref=経路名</code> のリンクを送ってください（例：<code>/write?ref=大学の同期</code>）。「声をかけた人数」は手で入力します。</p>
<table class="t"><thead><tr><th>経路</th><th>声をかけた人数</th><th>開いた</th><th>書き始めた</th><th>書き終えた</th><th>完了率</th><th>オファー希望</th></tr></thead><tbody>
${rows.map((r) => html`<tr><td>${r.ref}</td><td><form method="post" action="/admin/invites" class="inline"><input type="hidden" name="ref" value="${r.ref}"><input type="number" min="0" name="count" value="${r.invited ?? ''}"><button>保存</button></form></td><td>${r.viewed}</td><td>${r.started}</td><td>${r.submitted}</td><td>${pct(r.submitted, r.invited)}</td><td>${r.optIn}（${pct(r.optIn, r.submitted)}）</td></tr>`)}
</tbody></table>
<form method="post" action="/admin/invites" class="inline add"><input name="ref" placeholder="新しい経路名" required><input type="number" min="0" name="count" placeholder="声をかけた人数" required><button>経路を追加</button></form>

<h2>目標の数字</h2>
<form method="post" action="/admin/settings" class="inline">
  完了率 <input type="number" min="0" max="100" step="0.1" name="goalCompletion" value="${settings.goalCompletion ?? ''}">%
  オファー希望率 <input type="number" min="0" max="100" step="0.1" name="goalOptIn" value="${settings.goalOptIn ?? ''}">%
  <button>保存</button>
</form>

<h2>体験記（${stories.length}件）</h2>
<p><a href="/admin/export.csv">CSVでダウンロード</a>（メールアドレス・本名・勤務先を含みます。取り扱いに注意してください）</p>
${stories.some((s) => s.sample) ? '' : html`<form method="post" action="/admin/samples" class="inline"><button>サンプル体験記を3件入れる</button><span class="help">高校生向けページの見え方の確認用。集計には含まれません。</span></form>`}
<table class="t"><thead><tr><th>登録日</th><th>タイトル</th><th>経路</th><th>オファー</th><th>本名公開</th><th>勤務先公開</th><th>読まれた</th><th>状態</th></tr></thead><tbody>
${stories.map((s) => html`<tr class="${s.sample ? 'sample' : ''}"><td>${fmtDate(s.createdAt)}</td><td><a href="/stories/${s.id}">${s.title}</a>${s.sample ? '（サンプル）' : ''}</td><td>${s.ref || '（なし）'}</td><td>${s.offerOptIn ? '○' : ''}</td><td>${s.showRealName ? '○' : ''}</td><td>${s.showCompany ? '○' : ''}</td><td>${viewCount(s.id)}</td>
<td><form method="post" action="/admin/stories/${s.id}/toggle" class="inline"><button>${s.status === 'published' ? '非公開にする' : '公開に戻す'}</button></form></td></tr>`)}
</tbody></table>`;
  return layout({ title: '検証ダッシュボード', body, nav: '' });
}

function message(title, text, status = '') {
  return layout({ title, body: html`<h1>${title}</h1><p>${text}</p><p><a href="/">トップへ</a></p>`, nav: status });
}

module.exports = { setDemo, home, story, writeForm, myPage, admin, message, esc };
