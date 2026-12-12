// 体験記フォーム：書きかけの自動保存・文字数カウント・「書き始めた」の記録
(function () {
  var form = document.getElementById('writeForm');
  if (!form) return;
  var isNew = form.dataset.mode === 'new';
  var KEY = 'mirai-taikenki:draft';
  var status = document.getElementById('draftStatus');
  var hasServerValues = Array.prototype.some.call(form.elements, function (el) {
    return (el.type === 'checkbox' ? el.checked : el.value) && el.name;
  });

  function updateCount(t) {
    var p = t.nextElementSibling;
    if (p && p.classList.contains('count')) p.textContent = Array.from(t.value).length + ' / ' + t.dataset.max + '文字';
  }

  // 書きかけを復元（新規登録のときだけ。入力エラーで戻ってきたときはサーバーの値を優先）
  if (isNew && !hasServerValues) {
    try {
      var draft = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (draft) {
        Object.keys(draft).forEach(function (k) {
          var el = form.elements[k];
          if (!el) return;
          if (el.type === 'checkbox') el.checked = !!draft[k]; else el.value = draft[k];
        });
        status.textContent = '書きかけの内容を復元しました';
      }
    } catch (e) { /* 無視 */ }
  }
  form.querySelectorAll('textarea').forEach(updateCount);

  var started = false, timer = null;
  function saveDraft() {
    if (!isNew) return;
    var data = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name) return;
      data[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    try { localStorage.setItem(KEY, JSON.stringify(data)); status.textContent = 'この端末に自動保存しました'; } catch (e) { /* 無視 */ }
  }

  form.addEventListener('input', function (ev) {
    if (ev.target.tagName === 'TEXTAREA') updateCount(ev.target);
    if (isNew && !started) {
      started = true;
      fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'form_start' }) }).catch(function () {});
    }
    clearTimeout(timer);
    timer = setTimeout(saveDraft, 600);
  });

  form.addEventListener('submit', function (ev) {
    // 未入力の必須項目があれば、そこまでスクロールして知らせる
    var missing = form.querySelector('input:invalid, select:invalid, textarea:invalid');
    if (missing) {
      ev.preventDefault();
      missing.scrollIntoView({ behavior: 'smooth', block: 'center' });
      missing.focus({ preventScroll: true });
      status.textContent = '未入力の必須項目があります';
      return;
    }
    if (isNew) saveDraft();
  });

})();
