/*
 * Report Quality Checker v2 — pure logic core.
 *
 * Shared by the browser UI (window.RQC) and Node tests (require).
 * This module has no I/O: it never touches the network, storage or the DOM.
 * All checks are heuristics; they do not guarantee that a report is accepted.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.RQC = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '2.0.0';

  /* ------------------------------------------------------------------ */
  /* 1. Evidence gate: exactly seven questions                           */
  /* ------------------------------------------------------------------ */

  var GATE_QUESTIONS = [
    {
      id: 'q1',
      short: 'Aset in-scope',
      text: 'Apa aset/endpoint in-scope yang tepat (host, path, parameter)?',
      hint: 'Contoh: GET https://api.example.test/v2/invoices/{id}, parameter "id". Sebutkan bahwa aset ini tercantum di scope program.'
    },
    {
      id: 'q2',
      short: 'Prasyarat penyerang',
      text: 'Apa prasyarat penyerang (peran, akun, konfigurasi) yang dibutuhkan?',
      hint: 'Contoh: dua akun biasa (penyerang A dan korban B), tanpa hak admin, tanpa interaksi korban.'
    },
    {
      id: 'q3',
      short: 'Langkah reproduksi',
      text: 'Apa langkah reproduksi yang tepat dan dapat diulang?',
      hint: 'Tulis langkah bernomor, lengkap dengan request yang dikirim. Orang lain harus bisa mengulanginya tanpa menebak.'
    },
    {
      id: 'q4',
      short: 'Hasil teramati vs diharapkan',
      text: 'Apa hasil yang teramati dibandingkan hasil yang diharapkan?',
      hint: 'Teramati: server mengembalikan 200 dengan data milik B. Diharapkan: 403/404.'
    },
    {
      id: 'q5',
      short: 'Dampak terbukti',
      text: 'Dampak apa yang benar-benar didemonstrasikan (bukan teori)?',
      hint: 'Hanya tulis dampak yang sudah Anda buktikan dengan akun uji sendiri.'
    },
    {
      id: 'q6',
      short: 'Artefak bukti',
      text: 'Artefak bukti apa yang dilampirkan, lengkap dengan timestamp/konteks?',
      hint: 'Contoh: screenshot, rekaman video, request/response yang sudah diredaksi, dengan timestamp UTC.'
    },
    {
      id: 'q7',
      short: 'Scope & aturan',
      text: 'Apakah scope/aturan program sudah dicek dan tidak ada pengujian out-of-scope atau merusak?',
      hint: 'Konfirmasi: hanya akun uji milik sendiri, tanpa DoS, tanpa akses ke data pengguna nyata, sesuai aturan program.'
    }
  ];

  var MIN_ANSWER_LENGTH = 20;
  var PLACEHOLDER_ANSWER = /^(?:n\/?a|na|todo|tbd|-+|\.+|\?+|x+|nanti|belum|tidak tahu|tidak ada|idk|none|lihat di atas|see above)$/i;
  var GATE_STATUSES = ['unset', 'pass', 'fail'];

  function evaluateGate(gate) {
    gate = gate || {};
    var items = [];
    var blockers = [];
    GATE_QUESTIONS.forEach(function (q, i) {
      var entry = gate[q.id] || {};
      var answer = typeof entry.answer === 'string' ? entry.answer.trim() : '';
      var status = GATE_STATUSES.indexOf(entry.status) >= 0 ? entry.status : 'unset';
      var problems = [];
      if (!answer) {
        problems.push('belum dijawab');
      } else if (answer.length < MIN_ANSWER_LENGTH || PLACEHOLDER_ANSWER.test(answer)) {
        problems.push('jawaban/bukti kurang substantif (min. ' + MIN_ANSWER_LENGTH + ' karakter, bukan placeholder)');
      }
      if (status === 'unset') {
        problems.push('status lulus/gagal belum dipilih');
      } else if (status === 'fail') {
        problems.push('ditandai GAGAL');
      }
      var pass = problems.length === 0;
      items.push({ id: q.id, number: i + 1, short: q.short, status: status, pass: pass, problems: problems });
      if (!pass) {
        blockers.push(blocker('gate', 'gate-' + q.id,
          'Pertanyaan ' + (i + 1) + ' (' + q.short + '): ' + problems.join('; ') + '.'));
      }
    });
    var passed = items.filter(function (it) { return it.pass; }).length;
    return { items: items, passed: passed, total: GATE_QUESTIONS.length, pass: passed === GATE_QUESTIONS.length, blockers: blockers };
  }

  /* ------------------------------------------------------------------ */
  /* 2. Speculative-language detector (English + Indonesian)             */
  /* ------------------------------------------------------------------ */

  // Rule: every match is a blocker. A report is READY only when all
  // speculative wording has been rewritten into observed facts.
  var SPECULATIVE_TERMS = {
    en: [
      'maybe', 'perhaps', 'possibly', 'possible', 'probably', 'probable', 'likely', 'unlikely',
      'might', 'could', 'could potentially', 'may be', 'may allow', 'may lead', 'may result',
      'may expose', 'would allow', 'would be able to', 'should be able to', 'in theory',
      'theoretically', 'theoretical', 'potential', 'potentially', 'presumably', 'supposedly',
      'hypothetically', 'it seems', 'seems to', 'seems like', 'appears to', 'i think',
      'i believe', 'i assume', 'assuming', 'i guess'
    ],
    id: [
      'mungkin', 'dimungkinkan', 'kemungkinan', 'kemungkinan besar', 'bisa saja', 'dapat saja',
      'bisa jadi', 'diduga', 'diperkirakan', 'berpotensi', 'potensi', 'potensial', 'seharusnya',
      'semestinya', 'mestinya', 'secara teori', 'secara teoritis', 'secara teoretis', 'teorinya',
      'kayaknya', 'sepertinya', 'tampaknya', 'kelihatannya', 'barangkali', 'agaknya', 'kira-kira',
      'asumsinya', 'saya rasa', 'saya pikir', 'saya kira'
    ]
  };

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildTermRegex(terms) {
    var alts = terms.slice().sort(function (a, b) { return b.length - a.length; })
      .map(function (t) { return escapeRegex(t).replace(/ /g, '\\s+'); });
    return new RegExp('(?<![\\p{L}\\p{N}_])(?:' + alts.join('|') + ')(?![\\p{L}\\p{N}_])', 'giu');
  }

  var SPECULATIVE_REGEX = {
    en: buildTermRegex(SPECULATIVE_TERMS.en),
    id: buildTermRegex(SPECULATIVE_TERMS.id)
  };

  var LANG_LABEL = { en: 'English', id: 'Indonesia' };

  function snippet(text, start, end, radius) {
    radius = radius || 32;
    var a = Math.max(0, start - radius);
    var b = Math.min(text.length, end + radius);
    var s = (a > 0 ? '…' : '') + text.slice(a, start) + '«' + text.slice(start, end) + '»' + text.slice(end, b) + (b < text.length ? '…' : '');
    return s.replace(/\s+/g, ' ').trim();
  }

  function scanSpeculative(fields) {
    var map = {};
    var order = [];
    (fields || []).forEach(function (f) {
      if (!f || typeof f.text !== 'string' || !f.text) { return; }
      // Scan the masked text so context snippets can never echo a secret.
      var text = maskSecretsInText(f.text);
      ['en', 'id'].forEach(function (lang) {
        var re = SPECULATIVE_REGEX[lang];
        re.lastIndex = 0;
        var m;
        while ((m = re.exec(text)) !== null) {
          var term = m[0].toLowerCase().replace(/\s+/g, ' ');
          var key = lang + ':' + term;
          if (!map[key]) {
            map[key] = { term: term, lang: lang, langLabel: LANG_LABEL[lang], count: 0, contexts: [] };
            order.push(key);
          }
          map[key].count += 1;
          if (map[key].contexts.length < 5) {
            map[key].contexts.push({ field: f.field, label: f.label, snippet: snippet(text, m.index, m.index + m[0].length) });
          }
        }
      });
    });
    var hits = order.map(function (k) { return map[k]; });
    var total = hits.reduce(function (n, h) { return n + h.count; }, 0);
    var blockers = hits.map(function (h) {
      var where = h.contexts.map(function (c) { return c.label; }).filter(uniq).join(', ');
      return blocker('speculative', 'spec-' + h.lang + '-' + h.term,
        'Bahasa spekulatif (' + h.langLabel + ') "' + h.term + '" ×' + h.count + ' di ' + where +
        ' — tulis ulang menjadi fakta yang teramati.');
    });
    return {
      hits: hits,
      total: total,
      countByLang: {
        en: hits.filter(function (h) { return h.lang === 'en'; }).reduce(function (n, h) { return n + h.count; }, 0),
        id: hits.filter(function (h) { return h.lang === 'id'; }).reduce(function (n, h) { return n + h.count; }, 0)
      },
      pass: total === 0,
      blockers: blockers
    };
  }

  /* ------------------------------------------------------------------ */
  /* 3. Severity-vs-impact matcher                                       */
  /* ------------------------------------------------------------------ */

  var SEVERITIES = [
    { id: 'none', label: 'None' },
    { id: 'low', label: 'Low' },
    { id: 'medium', label: 'Medium' },
    { id: 'high', label: 'High' },
    { id: 'critical', label: 'Critical' }
  ];

  var IMPACT_SCOPES = [
    { id: 'self', label: 'Hanya diri sendiri (akun penyerang)' },
    { id: 'single_user', label: 'Satu pengguna lain' },
    { id: 'many_users', label: 'Banyak pengguna' },
    { id: 'admin', label: 'Admin / akun berhak tinggi' },
    { id: 'full_system', label: 'Seluruh sistem / server' }
  ];

  var IMPACT_TYPES = [
    { id: 'none', label: 'Tidak ada dampak keamanan' },
    { id: 'info_low', label: 'Kebocoran info non-sensitif (versi, path, metadata)' },
    { id: 'info_sensitive', label: 'Kebocoran data sensitif (PII, data privat, token)' },
    { id: 'modification', label: 'Modifikasi data / aksi tanpa otorisasi' },
    { id: 'takeover', label: 'Pengambilalihan akun (account takeover)' },
    { id: 'rce', label: 'Eksekusi kode jarak jauh (RCE) / kompromi server' }
  ];

  // SEVERITY_MATRIX[impactType][scope] = [minIndex, maxIndex] into SEVERITIES.
  // A claimed severity outside the range is a mismatch and blocks READY.
  var SEVERITY_MATRIX = {
    none:           { self: [0, 0], single_user: [0, 0], many_users: [0, 0], admin: [0, 0], full_system: [0, 0] },
    info_low:       { self: [0, 0], single_user: [0, 1], many_users: [1, 1], admin: [1, 2], full_system: [1, 2] },
    info_sensitive: { self: [0, 0], single_user: [1, 2], many_users: [2, 3], admin: [2, 3], full_system: [3, 4] },
    modification:   { self: [0, 0], single_user: [1, 2], many_users: [2, 3], admin: [3, 3], full_system: [3, 4] },
    takeover:       { self: [0, 0], single_user: [2, 3], many_users: [3, 4], admin: [3, 4], full_system: [4, 4] },
    rce:            { self: [0, 1], single_user: [2, 3], many_users: [3, 4], admin: [4, 4], full_system: [4, 4] }
  };

  function indexOfId(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return i; } }
    return -1;
  }

  function labelOf(list, id) {
    var i = indexOfId(list, id);
    return i >= 0 ? list[i].label : '';
  }

  function rangeLabel(range) {
    var a = SEVERITIES[range[0]].label;
    var b = SEVERITIES[range[1]].label;
    return a === b ? a : a + '–' + b;
  }

  function matchSeverity(sev) {
    sev = sev || {};
    var claimedIdx = indexOfId(SEVERITIES, sev.claimed);
    var scopeOk = indexOfId(IMPACT_SCOPES, sev.scope) >= 0;
    var typeOk = indexOfId(IMPACT_TYPES, sev.impactType) >= 0;
    var blockers = [];
    var missing = [];
    if (claimedIdx < 0) { missing.push('severity yang diklaim'); }
    if (!scopeOk) { missing.push('siapa yang terdampak'); }
    if (!typeOk) { missing.push('jenis dampak'); }
    if (missing.length) {
      blockers.push(blocker('severity', 'sev-missing', 'Severity vs dampak: belum dipilih — ' + missing.join(', ') + '.'));
      return { complete: false, pass: false, status: 'incomplete', range: null, rangeLabel: '', blockers: blockers };
    }
    var range = SEVERITY_MATRIX[sev.impactType][sev.scope];
    var status = 'match';
    if (claimedIdx > range[1]) { status = 'overclaimed'; }
    else if (claimedIdx < range[0]) { status = 'underclaimed'; }
    var claimedLabel = SEVERITIES[claimedIdx].label;
    if (status !== 'match') {
      blockers.push(blocker('severity', 'sev-' + status,
        'Severity tidak cocok: diklaim ' + claimedLabel + ', tetapi dampak yang didemonstrasikan (' +
        labelOf(IMPACT_SCOPES, sev.scope) + ' / ' + labelOf(IMPACT_TYPES, sev.impactType) +
        ') hanya mendukung ' + rangeLabel(range) + '.'));
    }
    return {
      complete: true,
      pass: status === 'match',
      status: status,
      claimed: claimedLabel,
      range: range,
      rangeLabel: rangeLabel(range),
      suggested: SEVERITIES.slice(range[0], range[1] + 1).map(function (s) { return s.label; }),
      blockers: blockers
    };
  }

  /* ------------------------------------------------------------------ */
  /* 4. Duplicate-risk checklist                                         */
  /* ------------------------------------------------------------------ */

  var DUPLICATE_CHECKS = [
    { id: 'searched_disclosed', text: 'Sudah mencari laporan yang di-disclose (mis. Hacktivity) dan known issues/changelog program.' },
    { id: 'root_cause', text: 'Sudah membedakan root cause vs gejala: ini bukan gejala lain dari root cause yang sudah dilaporkan.' },
    { id: 'same_asset', text: 'Sudah memeriksa laporan pada aset/endpoint/parameter yang sama.' },
    { id: 'not_variant', text: 'Ini bukan varian dari bug yang sudah diketahui (atau perbedaannya dijelaskan di pernyataan kebaruan).' },
    { id: 'policy_checked', text: 'Kebijakan duplikat program sudah dibaca dan dipahami.' }
  ];

  var DUPLICATE_RISK_LEVELS = [
    { id: 'low', label: 'Rendah — tidak ditemukan laporan serupa' },
    { id: 'medium', label: 'Sedang — ada laporan mirip, perbedaannya jelas dan dijelaskan' },
    { id: 'high', label: 'Tinggi — kemungkinan besar duplikat' }
  ];

  var MIN_NOVELTY_LENGTH = 40;

  function evaluateDuplicate(dup) {
    dup = dup || {};
    var checks = dup.checks || {};
    var blockers = [];
    var items = DUPLICATE_CHECKS.map(function (c) {
      var done = checks[c.id] === true;
      if (!done) {
        blockers.push(blocker('duplicate', 'dup-' + c.id, 'Checklist duplikat belum dicentang: ' + c.text));
      }
      return { id: c.id, done: done };
    });
    var novelty = typeof dup.novelty === 'string' ? dup.novelty.trim() : '';
    var noveltyOk = novelty.length >= MIN_NOVELTY_LENGTH;
    if (!noveltyOk) {
      blockers.push(blocker('duplicate', 'dup-novelty',
        'Pernyataan kebaruan (novelty) belum ditulis atau terlalu pendek (min. ' + MIN_NOVELTY_LENGTH + ' karakter).'));
    }
    var risk = indexOfId(DUPLICATE_RISK_LEVELS, dup.risk) >= 0 ? dup.risk : '';
    if (!risk) {
      blockers.push(blocker('duplicate', 'dup-risk-unset', 'Penilaian risiko duplikat belum dipilih.'));
    } else if (risk === 'high') {
      blockers.push(blocker('duplicate', 'dup-risk-high', 'Risiko duplikat dinilai TINGGI — selidiki dulu sebelum mengirim.'));
    }
    return { items: items, noveltyOk: noveltyOk, risk: risk, pass: blockers.length === 0, blockers: blockers };
  }

  /* ------------------------------------------------------------------ */
  /* 5. Redaction scan (secrets / PII)                                   */
  /* ------------------------------------------------------------------ */

  var PLACEHOLDER_VALUE = /^(?:\[[^\]]*\]?|<[^>]*>?|\{\{?[^}]*\}?\}?|\*+|•+|x{3,}|\.{3,}|…|redacted\]?|null|none|undefined|true|false|example|changeme|placeholder)[,.;)]*$/i;

  function luhnValid(digits) {
    var sum = 0;
    var alt = false;
    for (var i = digits.length - 1; i >= 0; i--) {
      var n = digits.charCodeAt(i) - 48;
      if (alt) { n *= 2; if (n > 9) { n -= 9; } }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  // Patterns are applied in priority order; a later match that overlaps an
  // earlier one is ignored. When `valueGroup` is set, the capture group must
  // sit at the end of the match and only that part is masked/redacted.
  var REDACTION_PATTERNS = [
    {
      id: 'private_key', label: 'Private key',
      regex: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/g
    },
    {
      id: 'url_credentials', label: 'Kredensial di URL',
      regex: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:\/@]+:([^\s@\/]+)@/gi, valueGroup: 1
    },
    {
      id: 'jwt', label: 'JWT',
      regex: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g
    },
    {
      id: 'bearer', label: 'Bearer token',
      regex: /\bbearer\s+([A-Za-z0-9\-._~+\/]{12,}=*)/gi, valueGroup: 1
    },
    {
      id: 'basic_auth', label: 'Basic auth',
      regex: /\bauthorization\s*:\s*basic\s+([A-Za-z0-9+\/]{8,}={0,2})/gi, valueGroup: 1
    },
    {
      id: 'aws_access_key', label: 'AWS access key ID',
      regex: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|AIPA)[A-Z0-9]{16}\b/g
    },
    {
      id: 'provider_token', label: 'API key/token layanan',
      regex: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{35}|glpat-[A-Za-z0-9_-]{20,})/g
    },
    {
      id: 'cookie_header', label: 'Header Cookie',
      regex: /(?:^|[\r\n])[ \t]*(?:set-)?cookie[ \t]*:[ \t]*([^\r\n]+)/gi, valueGroup: 1,
      validate: function (value) {
        return value.split(/;\s*/).some(function (pair) {
          var eq = pair.indexOf('=');
          if (eq < 0) { return false; }
          var v = pair.slice(eq + 1).trim();
          return v.length >= 6 && !PLACEHOLDER_VALUE.test(v);
        });
      }
    },
    {
      id: 'session_id', label: 'Session ID',
      regex: /\b(?:session[_-]?id|sessid|phpsessid|jsessionid|connect\.sid|sid|session|remember[_-]?token)\s*[=:]\s*["']?([A-Za-z0-9%._\-+\/=]{8,})/gi, valueGroup: 1
    },
    {
      id: 'secret_assignment', label: 'Password/secret/API key',
      regex: /\b(?:aws[_-]?secret[_-]?access[_-]?key|client[_-]?secret|secret[_-]?key|api[_-]?key|apikey|access[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|password|passwd|pwd|passcode|secret|token|kata[ _-]?sandi|sandi)["']?\s*[:=]\s*["']?([^\s"',;&]{4,})/gi, valueGroup: 1,
      validate: function (value) { return !PLACEHOLDER_VALUE.test(value); }
    },
    {
      id: 'email', label: 'Alamat email',
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g
    },
    {
      id: 'credit_card', label: 'Nomor kartu pembayaran',
      regex: /(?<![\d-])[3-6]\d(?:[ -]?\d){11,17}(?![\d-])/g,
      validate: function (value) {
        var d = value.replace(/\D/g, '');
        return d.length >= 13 && d.length <= 19 && luhnValid(d);
      }
    },
    {
      id: 'national_id', label: 'Nomor identitas (mis. NIK 16 digit)',
      regex: /(?<!\d)\d{16}(?!\d)/g
    },
    {
      id: 'phone', label: 'Nomor telepon',
      regex: /(?<![\w+])(?:\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}|08\d{2}[\s.-]?\d{3,4}[\s.-]?\d{3,5})(?!\w)/g
    }
  ];

  function maskValue(value) {
    var len = value.length;
    if (len >= 16) { return value.slice(0, 4) + '…[' + len + ' karakter disamarkan]'; }
    if (len >= 8) { return value.slice(0, 2) + '…[' + len + ' karakter disamarkan]'; }
    return '…[' + len + ' karakter disamarkan]';
  }

  function maskEmail(value) {
    var at = value.indexOf('@');
    var local = value.slice(0, at);
    var domain = value.slice(at + 1);
    var tld = domain.lastIndexOf('.');
    return local.charAt(0) + '***@' + domain.charAt(0) + '***' + (tld > 0 ? domain.slice(tld) : '');
  }

  function findSecretSpans(text) {
    var spans = [];
    if (typeof text !== 'string' || !text) { return spans; }
    function overlaps(s, e) {
      for (var i = 0; i < spans.length; i++) {
        if (s < spans[i].end && e > spans[i].start) { return true; }
      }
      return false;
    }
    REDACTION_PATTERNS.forEach(function (p) {
      p.regex.lastIndex = 0;
      var m;
      while ((m = p.regex.exec(text)) !== null) {
        if (m[0].length === 0) { p.regex.lastIndex++; continue; }
        var value = p.valueGroup ? m[p.valueGroup] : m[0];
        if (!value) { continue; }
        var start = p.valueGroup ? m.index + m[0].length - value.length : m.index;
        var end = start + value.length;
        if (p.validate && !p.validate(value)) { continue; }
        if (overlaps(start, end)) { continue; }
        var prefix = p.valueGroup ? m[0].slice(0, m[0].length - value.length).replace(/^[\r\n]+/, '').trim() : '';
        var masked = p.id === 'email' ? maskEmail(value) : (prefix ? prefix + ' ' : '') + maskValue(value);
        spans.push({ type: p.id, label: p.label, start: start, end: end, masked: masked });
      }
    });
    spans.sort(function (a, b) { return a.start - b.start; });
    return spans;
  }

  function maskSecretsInText(text) {
    if (typeof text !== 'string' || !text) { return typeof text === 'string' ? text : ''; }
    var spans = findSecretSpans(text);
    var out = text;
    for (var i = spans.length - 1; i >= 0; i--) {
      out = out.slice(0, spans[i].start) + '[REDACTED:' + spans[i].type + ']' + out.slice(spans[i].end);
    }
    return out;
  }

  function scanRedaction(fields) {
    var findings = [];
    (fields || []).forEach(function (f) {
      if (!f || typeof f.text !== 'string') { return; }
      findSecretSpans(f.text).forEach(function (s) {
        // Only masked data leaves this function; raw values are never returned.
        findings.push({ type: s.type, label: s.label, field: f.field, fieldLabel: f.label, masked: s.masked });
      });
    });
    var byType = {};
    findings.forEach(function (fd) {
      var k = fd.type;
      if (!byType[k]) { byType[k] = { label: fd.label, count: 0, fields: [] }; }
      byType[k].count += 1;
      if (byType[k].fields.indexOf(fd.fieldLabel) < 0) { byType[k].fields.push(fd.fieldLabel); }
    });
    var blockers = Object.keys(byType).map(function (k) {
      var b = byType[k];
      return blocker('redaction', 'red-' + k,
        'Data sensitif terdeteksi: ' + b.label + ' ×' + b.count + ' di ' + b.fields.join(', ') +
        ' — hapus atau ganti dengan [REDACTED].');
    });
    return { findings: findings, total: findings.length, pass: findings.length === 0, blockers: blockers };
  }

  /* ------------------------------------------------------------------ */
  /* Report model + overall verdict                                      */
  /* ------------------------------------------------------------------ */

  var MIN_DRAFT_LENGTH = 80;

  function emptyReport() {
    var gate = {};
    GATE_QUESTIONS.forEach(function (q) { gate[q.id] = { answer: '', status: 'unset' }; });
    var checks = {};
    DUPLICATE_CHECKS.forEach(function (c) { checks[c.id] = false; });
    return {
      title: '',
      draft: '',
      gate: gate,
      severity: { claimed: '', scope: '', impactType: '' },
      duplicate: { checks: checks, novelty: '', risk: '' }
    };
  }

  function str(v) { return typeof v === 'string' ? v : ''; }

  function normalizeReport(input) {
    var r = emptyReport();
    input = input || {};
    r.title = str(input.title);
    r.draft = str(input.draft);
    var g = input.gate || {};
    GATE_QUESTIONS.forEach(function (q) {
      var e = g[q.id] || {};
      r.gate[q.id] = { answer: str(e.answer), status: GATE_STATUSES.indexOf(e.status) >= 0 ? e.status : 'unset' };
    });
    var s = input.severity || {};
    r.severity = { claimed: str(s.claimed), scope: str(s.scope), impactType: str(s.impactType) };
    var d = input.duplicate || {};
    var c = d.checks || {};
    DUPLICATE_CHECKS.forEach(function (k) { r.duplicate.checks[k.id] = c[k.id] === true; });
    r.duplicate.novelty = str(d.novelty);
    r.duplicate.risk = str(d.risk);
    return r;
  }

  function collectTextFields(r) {
    var fields = [
      { field: 'title', label: 'Judul', text: r.title },
      { field: 'draft', label: 'Draf laporan', text: r.draft }
    ];
    GATE_QUESTIONS.forEach(function (q, i) {
      fields.push({ field: 'gate.' + q.id, label: 'Jawaban P' + (i + 1), text: r.gate[q.id].answer });
    });
    fields.push({ field: 'duplicate.novelty', label: 'Pernyataan kebaruan', text: r.duplicate.novelty });
    return fields;
  }

  function evaluateMeta(r) {
    var blockers = [];
    if (r.title.trim().length < 10) {
      blockers.push(blocker('meta', 'meta-title', 'Judul laporan kosong atau terlalu pendek (min. 10 karakter).'));
    }
    if (r.draft.trim().length < MIN_DRAFT_LENGTH) {
      blockers.push(blocker('meta', 'meta-draft', 'Draf laporan kosong atau terlalu pendek (min. ' + MIN_DRAFT_LENGTH + ' karakter).'));
    }
    return { pass: blockers.length === 0, blockers: blockers };
  }

  function evaluate(input) {
    var r = normalizeReport(input);
    var fields = collectTextFields(r);
    var meta = evaluateMeta(r);
    var gate = evaluateGate(r.gate);
    var speculative = scanSpeculative(fields);
    var severity = matchSeverity(r.severity);
    var duplicate = evaluateDuplicate(r.duplicate);
    var redaction = scanRedaction(fields);
    var blockers = [].concat(meta.blockers, gate.blockers, speculative.blockers, severity.blockers, duplicate.blockers, redaction.blockers);
    var ready = blockers.length === 0;
    return {
      ready: ready,
      verdict: ready ? 'READY' : 'NOT READY',
      blockers: blockers,
      sections: { meta: meta, gate: gate, speculative: speculative, severity: severity, duplicate: duplicate, redaction: redaction }
    };
  }

  function blocker(section, code, message) {
    return { section: section, code: code, message: message };
  }

  function uniq(v, i, arr) { return arr.indexOf(v) === i; }

  /* ------------------------------------------------------------------ */
  /* 6. Export gate                                                      */
  /* ------------------------------------------------------------------ */

  var WATERMARK = 'DRAFT-NOT-READY';
  var EXPORT_FORMATS = {
    md: { ext: 'md', mime: 'text/markdown' },
    txt: { ext: 'txt', mime: 'text/plain' },
    json: { ext: 'json', mime: 'application/json' }
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function stamp(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + '-' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + 'Z';
  }

  function slugify(s) {
    var slug = String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
    return slug || 'laporan';
  }

  function gateStatusLabel(item) {
    if (item.pass) { return 'LULUS'; }
    if (item.status === 'fail') { return 'GAGAL'; }
    return 'BELUM LENGKAP';
  }

  // Builds the export entirely from a fresh evaluation, so a caller can never
  // obtain a READY export for a report that is blocked.
  function buildExport(input, format, options) {
    var fmt = EXPORT_FORMATS[format] ? format : 'md';
    var now = (options && options.now instanceof Date) ? options.now : new Date();
    var r = normalizeReport(input);
    var ev = evaluate(r);
    var status = ev.ready ? 'READY' : WATERMARK;

    // Mask anything secret-looking before it is written to the file.
    var safe = normalizeReport(r);
    safe.title = maskSecretsInText(safe.title);
    safe.draft = maskSecretsInText(safe.draft);
    GATE_QUESTIONS.forEach(function (q) { safe.gate[q.id].answer = maskSecretsInText(safe.gate[q.id].answer); });
    safe.duplicate.novelty = maskSecretsInText(safe.duplicate.novelty);

    var filename = status + '_' + slugify(safe.title) + '_' + stamp(now) + '.' + EXPORT_FORMATS[fmt].ext;
    var content;
    if (fmt === 'json') {
      content = JSON.stringify(buildJson(safe, ev, status, now), null, 2) + '\n';
    } else {
      content = buildText(safe, ev, status, now, fmt === 'md');
    }
    return { filename: filename, content: content, mime: EXPORT_FORMATS[fmt].mime, status: status, ready: ev.ready, blockers: ev.blockers };
  }

  function buildJson(safe, ev, status, now) {
    var sev = ev.sections.severity;
    var out = {
      status: status,
      generatedBy: 'Report Quality Checker v2 ' + VERSION + ' (lokal, offline)',
      generatedAt: now.toISOString(),
      notice: status === 'READY'
        ? 'Lulus semua pemeriksaan heuristik lokal. Ini bukan jaminan laporan diterima. Tidak ada yang dikirim otomatis.'
        : 'DRAFT-NOT-READY — JANGAN DIKIRIM. Laporan belum lulus pemeriksaan; lihat daftar blocker.',
      blockers: ev.blockers.map(function (b) { return { section: b.section, message: b.message }; }),
      report: {
        title: safe.title,
        draft: safe.draft,
        severity: {
          claimed: safe.severity.claimed,
          scope: safe.severity.scope,
          impactType: safe.severity.impactType,
          defensibleRange: sev.rangeLabel || null,
          status: sev.status
        },
        evidenceGate: GATE_QUESTIONS.map(function (q, i) {
          var item = ev.sections.gate.items[i];
          return { number: i + 1, question: q.text, status: gateStatusLabel(item), answer: safe.gate[q.id].answer };
        }),
        duplicateRisk: {
          checks: DUPLICATE_CHECKS.map(function (c) { return { item: c.text, done: safe.duplicate.checks[c.id] }; }),
          risk: safe.duplicate.risk,
          novelty: safe.duplicate.novelty
        }
      },
      checks: {
        speculative: ev.sections.speculative.hits.map(function (h) { return { term: h.term, lang: h.lang, count: h.count }; }),
        redaction: ev.sections.redaction.findings.map(function (f) { return { type: f.type, field: f.fieldLabel, masked: f.masked }; })
      }
    };
    if (status !== 'READY') { out.watermark = WATERMARK; }
    return out;
  }

  function buildText(safe, ev, status, now, md) {
    var L = [];
    var h1 = md ? '# ' : '';
    var h2 = md ? '## ' : '';
    var h3 = md ? '### ' : '';
    var sev = ev.sections.severity;
    var rule = md ? '' : '========================================================================';

    if (status === 'READY') {
      if (md) {
        L.push('<!-- STATUS: READY | Report Quality Checker v2 ' + VERSION + ' | ' + now.toISOString() + ' -->');
        L.push('<!-- Lulus semua pemeriksaan heuristik lokal. Bukan jaminan diterima. Tidak ada yang dikirim otomatis. -->');
      } else {
        L.push('STATUS: READY');
        L.push('Report Quality Checker v2 ' + VERSION + ' | ' + now.toISOString());
        L.push('Lulus semua pemeriksaan heuristik lokal. Bukan jaminan diterima. Tidak ada yang dikirim otomatis.');
        L.push(rule);
      }
      L.push('');
    } else {
      if (md) {
        L.push('# ' + WATERMARK + ' — JANGAN DIKIRIM / DO NOT SUBMIT');
        L.push('');
        L.push('> **STATUS: ' + WATERMARK + '.** Laporan ini belum lulus pemeriksaan Report Quality Checker v2 (' + now.toISOString() + ').');
        L.push('> Perbaiki semua blocker di bawah ini sebelum mengirim.');
      } else {
        L.push('STATUS: ' + WATERMARK + ' — JANGAN DIKIRIM / DO NOT SUBMIT');
        L.push('Report Quality Checker v2 ' + VERSION + ' | ' + now.toISOString());
        L.push(rule);
      }
      L.push('');
      L.push(h2 + 'Blocker (' + ev.blockers.length + ')');
      L.push('');
      ev.blockers.forEach(function (b, i) { L.push((i + 1) + '. ' + b.message); });
      L.push('');
      if (!md) { L.push(rule); L.push(''); }
    }

    L.push(h1 + (safe.title || '(tanpa judul)'));
    L.push('');
    var sevLine = 'Severity diklaim: ' + (labelOf(SEVERITIES, safe.severity.claimed) || '-') +
      (sev.rangeLabel ? ' (rentang yang dapat dipertahankan: ' + sev.rangeLabel + ')' : '');
    var impLine = 'Dampak yang didemonstrasikan: ' + (labelOf(IMPACT_SCOPES, safe.severity.scope) || '-') + ' / ' + (labelOf(IMPACT_TYPES, safe.severity.impactType) || '-');
    L.push(md ? '- **' + sevLine.replace(': ', ':** ') : sevLine);
    L.push(md ? '- **' + impLine.replace(': ', ':** ') : impLine);
    L.push('');
    L.push(h2 + 'Laporan');
    L.push('');
    L.push(safe.draft || '(kosong)');
    L.push('');
    L.push(h2 + 'Evidence gate (7 pertanyaan)');
    L.push('');
    GATE_QUESTIONS.forEach(function (q, i) {
      var item = ev.sections.gate.items[i];
      L.push(h3 + (i + 1) + '. ' + q.text + ' — ' + gateStatusLabel(item));
      L.push('');
      L.push(safe.gate[q.id].answer || '(belum dijawab)');
      L.push('');
    });
    L.push(h2 + 'Risiko duplikat');
    L.push('');
    DUPLICATE_CHECKS.forEach(function (c) {
      L.push('- [' + (safe.duplicate.checks[c.id] ? 'x' : ' ') + '] ' + c.text);
    });
    L.push('');
    L.push('Risiko duplikat: ' + (labelOf(DUPLICATE_RISK_LEVELS, safe.duplicate.risk) || '-'));
    L.push('');
    L.push('Pernyataan kebaruan: ' + (safe.duplicate.novelty || '(belum ditulis)'));
    L.push('');

    if (status !== 'READY') {
      var spec = ev.sections.speculative.hits;
      var red = ev.sections.redaction.findings;
      if (spec.length) {
        L.push(h2 + 'Bahasa spekulatif yang harus ditulis ulang');
        L.push('');
        spec.forEach(function (hh) { L.push('- "' + hh.term + '" (' + hh.langLabel + ') ×' + hh.count); });
        L.push('');
      }
      if (red.length) {
        L.push(h2 + 'Temuan redaksi (sudah disamarkan di file ini)');
        L.push('');
        red.forEach(function (f) { L.push('- ' + f.label + ' di ' + f.fieldLabel + ': ' + f.masked); });
        L.push('');
      }
      L.push((md ? '---\n\n**' : '') + WATERMARK + ' — JANGAN DIKIRIM' + (md ? '**' : ''));
      L.push('');
    }
    return L.join('\n');
  }

  return {
    VERSION: VERSION,
    GATE_QUESTIONS: GATE_QUESTIONS,
    MIN_ANSWER_LENGTH: MIN_ANSWER_LENGTH,
    SPECULATIVE_TERMS: SPECULATIVE_TERMS,
    SEVERITIES: SEVERITIES,
    IMPACT_SCOPES: IMPACT_SCOPES,
    IMPACT_TYPES: IMPACT_TYPES,
    SEVERITY_MATRIX: SEVERITY_MATRIX,
    DUPLICATE_CHECKS: DUPLICATE_CHECKS,
    DUPLICATE_RISK_LEVELS: DUPLICATE_RISK_LEVELS,
    MIN_NOVELTY_LENGTH: MIN_NOVELTY_LENGTH,
    REDACTION_TYPES: REDACTION_PATTERNS.map(function (p) { return { id: p.id, label: p.label }; }),
    WATERMARK: WATERMARK,
    emptyReport: emptyReport,
    normalizeReport: normalizeReport,
    evaluateGate: evaluateGate,
    scanSpeculative: scanSpeculative,
    matchSeverity: matchSeverity,
    evaluateDuplicate: evaluateDuplicate,
    scanRedaction: scanRedaction,
    maskSecretsInText: maskSecretsInText,
    evaluate: evaluate,
    buildExport: buildExport,
    rangeLabel: rangeLabel,
    slugify: slugify
  };
});
