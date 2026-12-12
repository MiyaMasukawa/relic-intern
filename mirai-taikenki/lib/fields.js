// フォーム項目の定義。フォーム表示・入力チェック・体験記ページ・CSV出力はすべてここから作る。
const PREFS = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '茨城県', '栃木県', '群馬県', '埼玉県', '千葉県', '東京都', '神奈川県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '岐阜県', '静岡県', '愛知県', '三重県', '滋賀県', '京都府', '大阪府', '兵庫県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県', '海外'];

const INDUSTRIES = ['IT・通信', 'メーカー', '商社', '金融・保険', '不動産・建設', '小売・流通', '物流・運輸', '広告・メディア・出版', 'コンサルティング', '医療・福祉', '教育', '公務員・団体', '飲食・ホテル・サービス', 'エネルギー・インフラ', 'その他'];

const MAJORS = ['経済・経営・商', '法・政治', '文学・語学', '社会・心理・教育', '国際・外国語', '理学', '工学・情報', '農学・環境', '医療・看護・薬', 'デザイン・芸術', 'その他', '大学には行っていない'];

const SECTIONS = [
  { key: 'identity', title: '名前と公開範囲', lead: '名前も勤務先も出さずに公開できます。高校生に見えるのはペンネームだけ、が初期設定です。' },
  { key: 'profile', title: '高校時代のあなた', lead: '読んだ高校生が「自分に近い人」を見つけるための情報です。' },
  { key: 'story', title: '体験記', lead: '上手に書く必要はありません。高校生のあなたに話しかけるつもりで、正直に。' },
  { key: 'career', title: '大学と今の仕事', lead: '' },
  { key: 'offer', title: '企業からのオファー', lead: '' },
];

const FIELDS = [
  // --- 名前と公開範囲 ---
  { section: 'identity', key: 'penName', label: 'ペンネーム', type: 'text', required: true, max: 20, placeholder: '例：物流のひと／みかん', help: '高校生に表示される名前です。' },
  { section: 'identity', key: 'realName', label: '本名', type: 'text', max: 30, help: '任意。下で「公開する」にしない限り表示されません。' },
  { section: 'identity', key: 'showRealName', label: '本名を公開する', type: 'checkbox' },
  { section: 'identity', key: 'company', label: '勤務先', type: 'text', max: 50, help: '任意。下で「公開する」にしない限り表示されません。' },
  { section: 'identity', key: 'showCompany', label: '勤務先を公開する', type: 'checkbox' },
  { section: 'identity', key: 'email', label: 'メールアドレス', type: 'email', max: 100, help: '任意・非公開。運営からの連絡にだけ使います。' },

  // --- 高校時代のプロフィール ---
  { section: 'profile', key: 'hometown', label: '出身地（高校の所在地）', type: 'select', options: PREFS, required: true },
  { section: 'profile', key: 'schoolType', label: '高校のタイプ', type: 'select', required: true, options: ['公立・普通科', '私立・普通科', '中高一貫校', '専門学科（商業・工業・農業など）', '総合学科', '高専', '通信制・定時制', 'その他'] },
  { section: 'profile', key: 'club', label: '部活', type: 'text', max: 40, required: true, placeholder: '例：サッカー部（3年の夏まで）／帰宅部でバイト' },
  { section: 'profile', key: 'grades', label: '高校時代の成績', type: 'select', required: true, options: ['上のほう', '真ん中より上', '真ん中くらい', '真ん中より下', '下のほう', '覚えていない'] },
  { section: 'profile', key: 'worry', label: '高校時代の悩み（ひとことで）', type: 'text', max: 60, required: true, placeholder: '例：やりたいことが何もなかった' },

  // --- 体験記本文 ---
  { section: 'story', key: 'title', label: 'タイトル', type: 'text', max: 60, required: true, placeholder: '例：やりたいことゼロだった私が、物流の仕事を面白がるまで' },
  { section: 'story', key: 'currentJob', label: '今の仕事', type: 'textarea', rows: 5, max: 1500, required: true, help: 'どんな会社で、毎日どんなことをしていますか。高校生にも分かる言葉で。面白いところ・大変なところも。' },
  { section: 'story', key: 'hsWorry', label: '高校生のとき、何に迷っていたか', type: 'textarea', rows: 5, max: 1500, required: true, help: '当時の気持ちをそのままに。「何も考えていなかった」も立派な答えです。' },
  { section: 'story', key: 'whyUniv', label: 'なぜその大学・学部を選んだか', type: 'textarea', rows: 5, max: 1500, required: true, help: '偏差値・場所・親や先生の意見・なんとなく、も正直に。' },
  { section: 'story', key: 'univLife', label: '大学で何をしたか', type: 'textarea', rows: 5, max: 1500, required: true, help: '授業・ゼミ・サークル・バイトなど、今につながっていることを中心に。' },
  { section: 'story', key: 'jobHunt', label: '就活でどう動いたか', type: 'textarea', rows: 5, max: 1500, required: true, help: 'いつ・何をきっかけに今の業界や職種を選んだか。' },
  { section: 'story', key: 'connection', label: '大学選びが今にどうつながったか', type: 'textarea', rows: 5, max: 1500, required: true, help: '「意外とつながっていない」も、高校生にとって大事な情報です。' },
  { section: 'story', key: 'message', label: '高校生の自分に言いたいこと', type: 'textarea', rows: 4, max: 800, required: true },

  // --- 大学と今の仕事 ---
  { section: 'career', key: 'major', label: '大学で学んだ分野', type: 'select', options: MAJORS, required: true, help: '高校生が「学部から」体験記を探すのに使います。' },
  { section: 'career', key: 'jobType', label: '職種', type: 'text', max: 30, required: true, placeholder: '例：法人営業／システムエンジニア／看護師' },
  { section: 'career', key: 'industry', label: '業界', type: 'select', options: INDUSTRIES, required: true },
  { section: 'career', key: 'years', label: '社会人になってからの経験年数', type: 'select', required: true, options: ['1年未満', '1〜2年', '3〜5年', '6〜9年', '10年以上'] },

  // --- オファー ---
  { section: 'offer', key: 'offerOptIn', label: 'この体験記に共感した企業からのオファーを受け取りたい', type: 'checkbox', help: '今はご意向をうかがうだけです。企業への公開やオファーの送付はまだ行いません。始めるときは、事前に必ずご連絡し、あらためて同意をいただきます。今の勤務先にオファー機能で表示されることはありません。' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// params: URLSearchParams
function validate(params) {
  const values = {};
  const errors = {};
  for (const f of FIELDS) {
    if (f.type === 'checkbox') {
      values[f.key] = params.get(f.key) === 'on';
      continue;
    }
    const v = (params.get(f.key) || '').replace(/\r\n/g, '\n').trim();
    values[f.key] = v;
    if (!v) {
      if (f.required) errors[f.key] = '入力してください';
      continue;
    }
    if (f.max && [...v].length > f.max) errors[f.key] = `${f.max}文字以内で入力してください（いま${[...v].length}文字）`;
    else if (f.type === 'select' && !f.options.includes(v)) errors[f.key] = '選択肢から選んでください';
    else if (f.type === 'email' && !EMAIL_RE.test(v)) errors[f.key] = 'メールアドレスの形式を確認してください';
  }
  if (values.showRealName && !values.realName) errors.realName = '本名を公開する場合は入力してください';
  if (values.showCompany && !values.company) errors.company = '勤務先を公開する場合は入力してください';
  return { values, errors };
}

function displayName(s) {
  return s.showRealName && s.realName ? s.realName : s.penName;
}

module.exports = { FIELDS, SECTIONS, INDUSTRIES, MAJORS, validate, displayName };
