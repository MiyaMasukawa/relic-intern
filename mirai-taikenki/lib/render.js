const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { FIELDS, SECTIONS, INDUSTRIES, MAJORS, displayName } = require('./fields');

// CSS・JS は public/ に置き、URL は /style.css のようにサイト直下にする。
// Vercel では public/ がそのまま静的ファイルとして配信される（関数を通さない）。手元では server.js が配る。
// ファイルが変わったら URL も変わるように、中身から作った番号（読めなければコミット番号）を付ける。
const PUBLIC = path.join(__dirname, '..', 'public');
const versions = {};
const asset = (name) => {
  if (!versions[name]) {
    try {
      versions[name] = crypto.createHash('sha1').update(fs.readFileSync(path.join(PUBLIC, name))).digest('hex').slice(0, 8);
    } catch {
      versions[name] = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || '1').slice(0, 8);
    }
  }
  return `/${name}?v=${versions[name]}`;
};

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

// 業界ごとの色（カードのアクセント）
const TONES = ['coral', 'sky', 'mint', 'lemon', 'lilac', 'peach'];
const tone = (str) => TONES[[...String(str)].reduce((a, c) => a + c.codePointAt(0), 0) % TONES.length];
const initial = (s) => [...displayName(s)][0] || '？';

// 体験記の「道のり」の順番
const JOURNEY = [
  { key: 'hsWorry', step: '高校生のとき' },
  { key: 'whyUniv', step: '大学選び' },
  { key: 'univLife', step: '大学生活' },
  { key: 'jobHunt', step: '就活' },
  { key: 'connection', step: 'そして今' },
];

function layout({ title, body, nav = 'student', scripts = [] }) {
  return '<!doctype html>' + html`<html lang="ja"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title ? title + ' | ' : ''}${SITE}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700;900&display=swap">
<link rel="stylesheet" href="${asset('style.css')}">
</head><body class="nav-${nav || 'none'}">
<header class="site"><div class="wrap">
  <a class="logo" href="/"><span class="logo-mark" aria-hidden="true"></span>${SITE}</a>
  <nav>
    <a href="/" class="${nav === 'student' ? 'on' : ''}">読む<small>高校生</small></a>
    <a href="/write" class="${nav === 'writer' ? 'on' : ''}">書く<small>社会人</small></a>
  </nav>
</div></header>
${demo ? html`<div class="demo-bar">デモ版です。入力した内容は一時的にしか保存されず、しばらくすると消えます。本名や勤務先など本当の情報は入れないでください。</div>` : ''}
<main class="wrap">${body}</main>
<footer class="site"><div class="wrap"><span class="logo small"><span class="logo-mark" aria-hidden="true"></span>${SITE}</span><span>合格体験記の「将来の目標」版</span></div></footer>
${scripts.map((s) => html`<script src="${asset(s)}"></script>`)}
</body></html>`.s;
}

// --- 高校生向け：一覧 ---
function home({ stories, viewCount, filter }) {
  const opt = (list, cur) => list.map((o) => html`<option ${o === cur ? raw('selected') : ''}>${o}</option>`);
  const filtered = filter.industry || filter.major;
  const body = html`
<section class="hero">
  <div class="hero-text">
    <p class="eyebrow">進路に迷っている高校生へ</p>
    <h1>「何を学びたいか」が<br>決まらないなら、<br><em>先に「なりたい大人」</em>を<br>探してみよう。</h1>
    <p class="lead">社会人の先輩が、高校生のときの迷いから今の仕事までを書いた体験記です。気になる仕事が見つかったら、その人が選んだ大学・学部をたどってみてください。</p>
  </div>
  <ol class="path" aria-label="体験記に書かれていること">
    ${JOURNEY.map((j, i) => html`<li style="--i:${i}"><span>${j.step}</span></li>`)}
  </ol>
</section>

<form class="filter" method="get" action="/">
  <label><span>仕事の業界</span><select name="industry"><option value="">すべて</option>${opt(INDUSTRIES, filter.industry)}</select></label>
  <label><span>大学で学んだ分野</span><select name="major"><option value="">すべて</option>${opt(MAJORS, filter.major)}</select></label>
  <button>しぼりこむ</button>
  ${filtered ? html`<a class="clear" href="/">条件をクリア</a>` : ''}
</form>

${stories.length === 0
    ? html`<p class="empty">まだ体験記がありません。${filtered ? '条件を変えてみてください。' : ''}</p>`
    : html`<p class="count-line">${stories.length}件の体験記</p><ul class="cards">${stories.map((s) => html`
  <li><a class="card tone-${tone(s.industry)}" href="/stories/${s.id}">
    <span class="card-top"><span class="industry">${s.industry}</span><span class="reads">${viewCount(s.id)}人が読みました</span></span>
    <span class="job">${s.jobType}<span class="years">社会人${s.years}</span></span>
    <strong class="title">${s.title}</strong>
    <span class="worry"><small>高校時代の悩み</small>${s.worry}</span>
    <span class="card-foot">
      <span class="who"><span class="avatar">${initial(s)}</span><span>${s.hometown}・${s.schoolType}<br><small>大学で学んだ分野：${s.major}</small></span></span>
    </span>
  </a></li>`)}</ul>`}`;
  return layout({ title: '体験記を読む', body });
}

// --- 高校生向け：体験記ページ ---
function story({ s, views }) {
  const label = (key) => FIELDS.find((x) => x.key === key).label;
  const body = html`
<p class="back"><a href="/">← 体験記の一覧へ</a></p>
<article class="story tone-${tone(s.industry)}">
  <header class="story-head">
    <p class="chips"><span class="industry">${s.industry}</span><span>${s.jobType}</span><span>社会人${s.years}</span></p>
    <h1>${s.title}</h1>
    <div class="byline">
      <span class="avatar big">${initial(s)}</span>
      <span><b>${displayName(s)}</b>${s.showCompany && s.company ? html`<small>${s.company}</small>` : ''}<small>${fmtDate(s.createdAt)}・${views}人が読みました</small></span>
    </div>
  </header>

  <dl class="profile">
    <div><dt>出身地</dt><dd>${s.hometown}</dd></div>
    <div><dt>高校</dt><dd>${s.schoolType}</dd></div>
    <div><dt>部活</dt><dd>${s.club}</dd></div>
    <div><dt>成績</dt><dd>${s.grades}</dd></div>
    <div><dt>大学で学んだ分野</dt><dd>${s.major}</dd></div>
    <div class="wide"><dt>高校時代の悩み</dt><dd>${s.worry}</dd></div>
  </dl>

  <section class="now">
    <h2><span class="tag">今の仕事</span>${s.jobType}</h2>
    <div class="text">${s.currentJob}</div>
  </section>

  <ol class="timeline">
    ${JOURNEY.map((j) => html`<li>
      <span class="step">${j.step}</span>
      <h2>${label(j.key)}</h2>
      <div class="text">${s[j.key]}</div>
    </li>`)}
  </ol>

  <section class="message">
    <h2>高校生の自分に言いたいこと</h2>
    <blockquote class="text">${s.message}</blockquote>
    <p class="sign">— ${displayName(s)}</p>
  </section>

  <nav class="more">
    <a href="/?industry=${encodeURIComponent(s.industry)}">同じ業界の体験記 →</a>
    <a href="/?major=${encodeURIComponent(s.major)}">同じ分野を学んだ人の体験記 →</a>
  </nav>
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
  <div class="hero-text">
    <p class="eyebrow">社会人のみなさんへ</p>
    <h1>あなたの道のりを、<br><em>進路に迷う高校生</em>に<br>届けてください。</h1>
    <p class="lead">「高校生のとき → 大学選び → 大学生活 → 就活 → 今の仕事」を、高校生向けに書く体験記です。自分のキャリアを振り返るきっかけにもなります。</p>
  </div>
  <ul class="points">
    <li><b>名前も勤務先も出さずに公開できます</b><span>表示はペンネームだけ、が初期設定です。</span></li>
    <li><b>何人の高校生に届いたか分かります</b><span>あなた専用のページで、読まれた数を確認できます。</span></li>
    <li><b>20〜30分で書けます</b><span>書きかけはこの端末に自動で保存されます。</span></li>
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
  return layout({ title: mode === 'new' ? '体験記を書く' : '体験記を編集', body, nav: 'writer', scripts: ['form.js'] });
}

// --- 社会人向け：マイページ（ログインの代わりに秘密のURL） ---
function myPage({ s, views, views7, baseUrl, justCreated, justSaved }) {
  const myUrl = `${baseUrl}/my/${s.editToken}`;
  const body = html`
${justCreated ? html`<p class="notice">体験記を公開しました。ありがとうございます！</p>` : ''}
${justSaved ? html`<p class="notice">変更を保存しました。</p>` : ''}
<section class="reach-card">
  <p class="eyebrow">あなたの体験記は</p>
  <div class="reach">
    <div class="main"><span class="big">${views}</span><span>人の高校生に<br>届きました</span></div>
    <div><span class="mid">${views7}</span><span>人（この7日間）</span></div>
  </div>
  <p class="note">同じ人が何度読んでも1人と数えます。あなた自身の閲覧は数えません。</p>
</section>
<h1 class="my-title">あなたの体験記</h1>
<dl class="mine">
  <div><dt>タイトル</dt><dd><a href="/stories/${s.id}">${s.title}</a></dd></div>
  <div><dt>表示される名前</dt><dd>${displayName(s)}${s.showCompany && s.company ? html`（${s.company}）` : '　※勤務先は非公開'}</dd></div>
  <div><dt>公開状態</dt><dd>${s.status === 'published' ? '公開中' : '非公開（運営が一時的に非公開にしています）'}</dd></div>
  <div><dt>オファーの受け取り</dt><dd>${s.offerOptIn ? '希望する' : '希望しない'}</dd></div>
</dl>
<p class="my-actions"><a class="btn" href="/my/${s.editToken}/edit">体験記を編集する</a></p>
<div class="keep">
  <h2>このページのURLを保存してください</h2>
  <p>このURLが、あなた専用のマイページへの入り口です（ログインはありません）。ブックマークするか、自分宛てにメモしておいてください。他の人には教えないでください。</p>
  <input readonly value="${myUrl}" onclick="this.select()">
</div>`;
  return layout({ title: 'マイページ', body, nav: 'writer', scripts: justCreated ? ['clear-draft.js'] : [] });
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
