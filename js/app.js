/*
 * Report Quality Checker v2 — browser UI.
 * All logic lives in core.js (window.RQC). This file only reads the form,
 * renders results and creates local file downloads. State is in memory only.
 */
(function () {
  'use strict';

  var C = window.RQC;
  var EX = window.RQCExamples;

  function $(id) { return document.getElementById(id); }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') { node.textContent = attrs[k]; }
        else if (k === 'className') { node.className = attrs[k]; }
        else if (attrs[k] === true) { node.setAttribute(k, ''); }
        else if (attrs[k] !== false && attrs[k] != null) { node.setAttribute(k, attrs[k]); }
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) { return; }
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function clear(node) { while (node.firstChild) { node.removeChild(node.firstChild); } }

  function fillSelect(select, items, placeholder) {
    clear(select);
    select.appendChild(el('option', { value: '', text: placeholder }));
    items.forEach(function (it) { select.appendChild(el('option', { value: it.id, text: it.label })); });
  }

  /* ---------------- build static form parts from core definitions ------ */

  function buildGate() {
    var list = $('gate-list');
    C.GATE_QUESTIONS.forEach(function (q, i) {
      var n = i + 1;
      var ansId = 'gate-' + q.id + '-answer';
      var hintId = 'gate-' + q.id + '-hint';
      var statusName = 'gate-' + q.id + '-status';
      var radios = [['pass', 'Lulus'], ['fail', 'Gagal'], ['unset', 'Belum dinilai']].map(function (s) {
        var rid = statusName + '-' + s[0];
        return el('span', { className: 'radio' }, [
          el('input', { type: 'radio', id: rid, name: statusName, value: s[0], 'data-gate': q.id, 'data-role': 'status' }),
          el('label', { for: rid, text: s[1] })
        ]);
      });
      var li = el('li', { className: 'gate-item', id: 'gate-item-' + q.id }, [
        el('div', { className: 'gate-head' }, [
          el('span', { className: 'gate-num', 'aria-hidden': 'true', text: String(n) }),
          el('label', { for: ansId, className: 'gate-q', text: n + '. ' + q.text })
        ]),
        el('p', { className: 'help', id: hintId, text: q.hint }),
        el('textarea', { id: ansId, rows: '3', 'data-gate': q.id, 'data-role': 'answer', 'aria-describedby': hintId, autocomplete: 'off' }),
        el('fieldset', { className: 'gate-status' }, [
          el('legend', { text: 'Status pertanyaan ' + n })
        ].concat(radios)),
        el('p', { className: 'gate-problems', id: 'gate-' + q.id + '-problems', 'aria-live': 'off' })
      ]);
      list.appendChild(li);
    });
  }

  function buildDuplicate() {
    var list = $('dup-list');
    C.DUPLICATE_CHECKS.forEach(function (c) {
      var id = 'dup-' + c.id;
      list.appendChild(el('li', null, [
        el('input', { type: 'checkbox', id: id, 'data-dup': c.id }),
        el('label', { for: id, text: c.text })
      ]));
    });
    fillSelect($('dup-risk'), C.DUPLICATE_RISK_LEVELS, '— pilih —');
  }

  function buildSeverity() {
    fillSelect($('sev-claimed'), C.SEVERITIES, '— pilih —');
    fillSelect($('sev-scope'), C.IMPACT_SCOPES, '— pilih —');
    fillSelect($('sev-type'), C.IMPACT_TYPES, '— pilih —');

    var table = $('sev-matrix');
    var thead = el('thead', null, [el('tr', null, [el('th', { scope: 'col', text: 'Jenis dampak (baris) / Terdampak (kolom)' })].concat(
      C.IMPACT_SCOPES.map(function (s) { return el('th', { scope: 'col', text: s.label }); })
    ))]);
    var tbody = el('tbody');
    C.IMPACT_TYPES.forEach(function (t) {
      tbody.appendChild(el('tr', null, [el('th', { scope: 'row', text: t.label })].concat(
        C.IMPACT_SCOPES.map(function (s) { return el('td', { text: C.rangeLabel(C.SEVERITY_MATRIX[t.id][s.id]) }); })
      )));
    });
    table.appendChild(thead);
    table.appendChild(tbody);
  }

  /* ---------------- read / write form <-> report object ------------------ */

  function readForm() {
    var r = C.emptyReport();
    r.title = $('title').value;
    r.draft = $('draft').value;
    C.GATE_QUESTIONS.forEach(function (q) {
      var checked = document.querySelector('input[name="gate-' + q.id + '-status"]:checked');
      r.gate[q.id] = { answer: $('gate-' + q.id + '-answer').value, status: checked ? checked.value : 'unset' };
    });
    r.severity = { claimed: $('sev-claimed').value, scope: $('sev-scope').value, impactType: $('sev-type').value };
    C.DUPLICATE_CHECKS.forEach(function (c) { r.duplicate.checks[c.id] = $('dup-' + c.id).checked; });
    r.duplicate.risk = $('dup-risk').value;
    r.duplicate.novelty = $('dup-novelty').value;
    return r;
  }

  function writeForm(input) {
    var r = C.normalizeReport(input);
    $('title').value = r.title;
    $('draft').value = r.draft;
    C.GATE_QUESTIONS.forEach(function (q) {
      $('gate-' + q.id + '-answer').value = r.gate[q.id].answer;
      var radio = $('gate-' + q.id + '-status-' + r.gate[q.id].status);
      if (radio) { radio.checked = true; }
    });
    $('sev-claimed').value = r.severity.claimed;
    $('sev-scope').value = r.severity.scope;
    $('sev-type').value = r.severity.impactType;
    C.DUPLICATE_CHECKS.forEach(function (c) { $('dup-' + c.id).checked = r.duplicate.checks[c.id]; });
    $('dup-risk').value = r.duplicate.risk;
    $('dup-novelty').value = r.duplicate.novelty;
  }

  function isEmptyForm() {
    return JSON.stringify(C.normalizeReport(readForm())) === JSON.stringify(C.emptyReport());
  }

  /* ---------------- rendering ------------------------------------------- */

  var SECTION_ANCHOR = {
    meta: 'sec-meta', gate: 'sec-gate', speculative: 'sec-speculative',
    severity: 'sec-severity', duplicate: 'sec-duplicate', redaction: 'sec-redaction'
  };
  var SECTION_NAME = {
    meta: 'Draf', gate: 'Evidence gate', speculative: 'Bahasa spekulatif',
    severity: 'Severity vs dampak', duplicate: 'Risiko duplikat', redaction: 'Redaksi'
  };

  var SEV_STATUS = { match: 'cocok', overclaimed: 'klaim terlalu tinggi', underclaimed: 'klaim terlalu rendah' };

  function badge(pass, textPass, textFail) {
    return el('span', { className: 'badge ' + (pass ? 'ok' : 'bad'), text: pass ? textPass : textFail });
  }

  function renderVerdict(ev) {
    var v = $('verdict');
    v.className = 'verdict ' + (ev.ready ? 'ready' : 'not-ready');
    v.querySelector('.verdict-label').textContent = ev.verdict;
    $('verdict-sub').textContent = ev.ready
      ? 'Semua pemeriksaan lokal lulus. Tetap tinjau manual sebelum mengirim.'
      : ev.blockers.length + ' blocker harus diselesaikan.';

    var s = ev.sections;
    var summary = $('summary');
    clear(summary);
    [
      ['meta', s.meta.pass, s.meta.pass ? 'lengkap' : 'belum lengkap'],
      ['gate', s.gate.pass, s.gate.passed + '/' + s.gate.total + ' lulus'],
      ['speculative', s.speculative.pass, s.speculative.total + ' istilah'],
      ['severity', s.severity.pass, s.severity.complete ? SEV_STATUS[s.severity.status] : 'belum dipilih'],
      ['duplicate', s.duplicate.pass, s.duplicate.pass ? 'lulus' : s.duplicate.blockers.length + ' masalah'],
      ['redaction', s.redaction.pass, s.redaction.total + ' temuan']
    ].forEach(function (row) {
      summary.appendChild(el('li', { className: row[1] ? 'ok' : 'bad' }, [
        el('a', { href: '#' + SECTION_ANCHOR[row[0]] }, [
          el('span', { className: 'dot', 'aria-hidden': 'true', text: row[1] ? 'OK' : 'X' }),
          el('span', { className: 'visually-hidden', text: row[1] ? 'Lulus: ' : 'Gagal: ' }),
          SECTION_NAME[row[0]] + ' — ' + row[2]
        ])
      ]));
    });

    var list = $('blockers');
    clear(list);
    if (!ev.blockers.length) {
      list.appendChild(el('li', { className: 'none', text: 'Tidak ada blocker.' }));
    }
    ev.blockers.forEach(function (b) {
      list.appendChild(el('li', null, [
        el('a', { href: '#' + SECTION_ANCHOR[b.section] }, [
          el('span', { className: 'tag', text: SECTION_NAME[b.section] }), ' ', b.message
        ])
      ]));
    });
  }

  function renderGate(ev) {
    ev.sections.gate.items.forEach(function (item) {
      var li = $('gate-item-' + item.id);
      li.classList.toggle('is-pass', item.pass);
      li.classList.toggle('is-fail', !item.pass);
      $('gate-' + item.id + '-problems').textContent = item.pass ? 'Lulus.' : 'Belum lulus: ' + item.problems.join('; ');
    });
  }

  function renderSpeculative(ev) {
    var box = $('spec-result');
    var s = ev.sections.speculative;
    clear(box);
    box.appendChild(el('p', null, [
      badge(s.pass, 'Tidak ada bahasa spekulatif', s.total + ' kemunculan (EN ' + s.countByLang.en + ', ID ' + s.countByLang.id + ')')
    ]));
    if (!s.hits.length) { return; }
    var tbody = el('tbody');
    s.hits.forEach(function (h) {
      var ctx = el('ul', { className: 'ctx' });
      h.contexts.forEach(function (c) { ctx.appendChild(el('li', null, [el('span', { className: 'where', text: c.label + ': ' }), c.snippet])); });
      tbody.appendChild(el('tr', null, [
        el('td', null, [el('code', { text: h.term })]),
        el('td', { text: h.langLabel }),
        el('td', { className: 'num', text: String(h.count) }),
        el('td', null, [ctx])
      ]));
    });
    box.appendChild(el('div', { className: 'table-scroll' }, [el('table', null, [
      el('caption', { className: 'visually-hidden', text: 'Istilah spekulatif yang ditemukan' }),
      el('thead', null, [el('tr', null, ['Istilah', 'Bahasa', 'Jumlah', 'Konteks'].map(function (t) { return el('th', { scope: 'col', text: t }); }))]),
      tbody
    ])]));
  }

  function renderSeverity(ev) {
    var s = ev.sections.severity;
    var box = $('sev-result');
    clear(box);
    box.className = 'result-box ' + (s.pass ? 'ok' : 'bad');
    if (!s.complete) {
      box.appendChild(el('p', { text: 'Pilih severity yang diklaim, siapa yang terdampak, dan jenis dampak yang sudah terbukti.' }));
      return;
    }
    var msg = {
      match: 'Cocok: ' + s.claimed + ' berada dalam rentang yang dapat dipertahankan.',
      overclaimed: 'Klaim terlalu tinggi (overclaim): ' + s.claimed + ' melebihi dampak yang terbukti.',
      underclaimed: 'Klaim terlalu rendah (underclaim): ' + s.claimed + ' di bawah dampak yang terbukti.'
    }[s.status];
    box.appendChild(el('p', null, [badge(s.pass, 'Cocok', 'Tidak cocok'), ' ', msg]));
    box.appendChild(el('p', null, ['Rentang severity yang disarankan: ', el('strong', { text: s.rangeLabel })]));
  }

  function renderRedaction(ev) {
    var s = ev.sections.redaction;
    var box = $('red-result');
    clear(box);
    box.appendChild(el('p', null, [badge(s.pass, 'Tidak ada temuan', s.total + ' temuan — hapus sebelum ekspor READY')]));
    if (!s.findings.length) { return; }
    var tbody = el('tbody');
    s.findings.forEach(function (f) {
      tbody.appendChild(el('tr', null, [
        el('td', { text: f.label }),
        el('td', { text: f.fieldLabel }),
        el('td', null, [el('code', { text: f.masked })])
      ]));
    });
    box.appendChild(el('div', { className: 'table-scroll' }, [el('table', null, [
      el('caption', { className: 'visually-hidden', text: 'Temuan data sensitif (tersamar)' }),
      el('thead', null, [el('tr', null, ['Jenis', 'Lokasi', 'Temuan (tersamar)'].map(function (t) { return el('th', { scope: 'col', text: t }); }))]),
      tbody
    ])]));
  }

  function renderExport(ev, report) {
    var ready = ev.ready;
    Array.prototype.forEach.call(document.querySelectorAll('.btn-export'), function (b) {
      var fmt = b.getAttribute('data-format');
      b.textContent = (ready ? 'Ekspor READY .' : 'Ekspor DRAFT-NOT-READY .') + fmt;
      b.classList.toggle('is-ready', ready);
      b.classList.toggle('is-draft', !ready);
    });
    $('export-filename').textContent = C.buildExport(report, 'md').filename;
    var pre = $('export-preview');
    if (!pre.hidden) { pre.textContent = C.buildExport(report, 'md').content; }
  }

  var lastEval = null;

  function update() {
    var report = readForm();
    var ev = C.evaluate(report);
    lastEval = ev;
    renderVerdict(ev);
    renderGate(ev);
    renderSpeculative(ev);
    renderSeverity(ev);
    renderRedaction(ev);
    renderExport(ev, report);
  }

  var timer = null;
  function scheduleUpdate() {
    if (timer) { clearTimeout(timer); }
    timer = setTimeout(update, 120);
  }

  /* ---------------- actions --------------------------------------------- */

  function download(file) {
    var blob = new Blob([file.content], { type: file.mime + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = el('a', { href: url, download: file.filename, className: 'visually-hidden' });
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function onExport(evt) {
    var fmt = evt.currentTarget.getAttribute('data-format');
    // The core re-evaluates the report itself; a blocked report always
    // produces a DRAFT-NOT-READY file regardless of UI state.
    download(C.buildExport(readForm(), fmt));
  }

  function loadExample(key) {
    if (!isEmptyForm() && !window.confirm('Ganti isi formulir saat ini dengan contoh SINTETIS?')) { return; }
    writeForm(EX[key].report);
    $('loaded-label').textContent = 'Dimuat: ' + EX[key].label;
    update();
  }

  function wipe() {
    if (!isEmptyForm() && !window.confirm('Hapus semua data di formulir? Tindakan ini tidak bisa dibatalkan.')) { return; }
    writeForm(C.emptyReport());
    var pre = $('export-preview');
    pre.textContent = '';
    pre.hidden = true;
    $('preview-btn').setAttribute('aria-expanded', 'false');
    $('loaded-label').textContent = 'Semua data dihapus dari memori.';
    update();
    $('title').focus();
  }

  function togglePreview() {
    var pre = $('export-preview');
    pre.hidden = !pre.hidden;
    $('preview-btn').setAttribute('aria-expanded', String(!pre.hidden));
    if (!pre.hidden) { pre.textContent = C.buildExport(readForm(), 'md').content; }
  }

  function init() {
    $('min-answer').textContent = String(C.MIN_ANSWER_LENGTH);
    $('min-novelty').textContent = String(C.MIN_NOVELTY_LENGTH);
    buildGate();
    buildSeverity();
    buildDuplicate();
    writeForm(C.emptyReport());

    var main = $('main');
    main.addEventListener('input', scheduleUpdate);
    main.addEventListener('change', scheduleUpdate);
    $('load-good').addEventListener('click', function () { loadExample('good'); });
    $('load-bad').addEventListener('click', function () { loadExample('bad'); });
    $('wipe').addEventListener('click', wipe);
    $('preview-btn').setAttribute('aria-expanded', 'false');
    $('preview-btn').addEventListener('click', togglePreview);
    Array.prototype.forEach.call(document.querySelectorAll('.btn-export'), function (b) {
      b.addEventListener('click', onExport);
    });
    update();
    // Exposed for manual inspection in devtools only.
    window.RQCApp = { evaluateNow: function () { update(); return lastEval; } };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
