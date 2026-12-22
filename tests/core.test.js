'use strict';
// Run: node --test   (Node built-in test runner, no dependencies)
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const EX = require('../js/examples.js');

const clone = (o) => JSON.parse(JSON.stringify(o));
const good = () => clone(EX.good.report);
const sections = (ev) => ev.blockers.map((b) => b.section);
const FIXED_NOW = new Date('2025-01-15T10:30:00Z');

/* 1. Evidence gate ------------------------------------------------------ */

test('gate: exactly seven questions are defined', () => {
  assert.equal(C.GATE_QUESTIONS.length, 7);
  assert.deepEqual(C.GATE_QUESTIONS.map((q) => q.id), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7']);
});

test('gate: all seven answered + pass => gate passes', () => {
  const g = C.evaluateGate(good().gate);
  assert.equal(g.pass, true);
  assert.equal(g.passed, 7);
  assert.equal(g.blockers.length, 0);
});

test('gate: empty gate => 7 blockers', () => {
  const g = C.evaluateGate(C.emptyReport().gate);
  assert.equal(g.pass, false);
  assert.equal(g.passed, 0);
  assert.equal(g.blockers.length, 7);
});

test('gate: failed, unset, short and placeholder answers each block', () => {
  const base = good().gate;
  const cases = [
    { status: 'fail', answer: base.q3.answer },
    { status: 'unset', answer: base.q3.answer },
    { status: 'pass', answer: 'too short' },
    { status: 'pass', answer: 'N/A' },
    { status: 'pass', answer: '' }
  ];
  for (const c of cases) {
    const gate = clone(base);
    gate.q3 = c;
    const g = C.evaluateGate(gate);
    assert.equal(g.pass, false, JSON.stringify(c));
    assert.equal(g.blockers.length, 1);
    assert.equal(g.blockers[0].code, 'gate-q3');
  }
});

test('gate: a failed gate question blocks the overall verdict', () => {
  const r = good();
  r.gate.q5.status = 'fail';
  const ev = C.evaluate(r);
  assert.equal(ev.ready, false);
  assert.deepEqual(sections(ev), ['gate']);
});

/* 2. Speculative language ------------------------------------------------ */

test('speculative EN: detects terms with counts and context', () => {
  const s = C.scanSpeculative([{ field: 'draft', label: 'Draf', text:
    'This could maybe allow takeover. Maybe it is possible. In theory an attacker should be able to read it; potentially worse.' }]);
  const byTerm = Object.fromEntries(s.hits.map((h) => [h.term, h]));
  assert.equal(byTerm.maybe.count, 2);
  assert.equal(byTerm.maybe.lang, 'en');
  for (const t of ['could', 'possible', 'in theory', 'should be able to', 'potentially']) {
    assert.ok(byTerm[t], 'missing ' + t);
  }
  assert.match(byTerm['in theory'].contexts[0].snippet, /«In theory»/);
  assert.equal(s.countByLang.id, 0);
  assert.equal(s.pass, false);
  assert.ok(s.blockers.length >= 6);
});

test('speculative EN: covers the documented core list', () => {
  for (const t of ['maybe', 'could', 'might', 'possibly', 'probably', 'likely', 'theoretically', 'potential', 'potentially', 'should be able to', 'in theory']) {
    const s = C.scanSpeculative([{ field: 'f', label: 'f', text: 'Finding: ' + t + ' here.' }]);
    assert.equal(s.total, 1, t);
    assert.equal(s.hits[0].lang, 'en');
  }
});

test('speculative ID: detects Indonesian terms, longest match, word boundaries', () => {
  const s = C.scanSpeculative([{ field: 'draft', label: 'Draf', text:
    'Mungkin ini bug. Kemungkinan besar data bocor, bisa saja admin terdampak. Diduga dan diperkirakan berpotensi parah; ' +
    'seharusnya ditolak, secara teori kayaknya begitu. Kata "memungkinkan" bukan istilah spekulatif di sini.' }]);
  const byTerm = Object.fromEntries(s.hits.map((h) => [h.term, h]));
  for (const t of ['mungkin', 'kemungkinan besar', 'bisa saja', 'diduga', 'diperkirakan', 'berpotensi', 'seharusnya', 'secara teori', 'kayaknya']) {
    assert.ok(byTerm[t], 'missing ' + t);
    assert.equal(byTerm[t].lang, 'id');
  }
  assert.equal(byTerm.mungkin.count, 1, '"mungkin" inside other words must not be counted');
  assert.equal(byTerm.kemungkinan, undefined, 'longest phrase wins');
  assert.equal(s.countByLang.en, 0);
});

test('speculative: factual text has no hits; hits block the verdict', () => {
  const clean = C.scanSpeculative([{ field: 'f', label: 'f', text: 'The server returned HTTP 200 with the victim invoice. Server mengembalikan data korban.' }]);
  assert.equal(clean.total, 0);
  const r = good();
  r.draft += '\nThis might also affect admins. Mungkin juga.';
  const ev = C.evaluate(r);
  assert.equal(ev.ready, false);
  assert.deepEqual([...new Set(sections(ev))], ['speculative']);
});

test('speculative: context snippets never echo secrets', () => {
  const secret = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aCJ9.c3ludGhldGljc2ln';
  const s = C.scanSpeculative([{ field: 'f', label: 'f', text: 'maybe ' + secret }]);
  assert.equal(s.total, 1);
  assert.ok(!JSON.stringify(s).includes(secret));
});

/* 3. Severity matcher ---------------------------------------------------- */

test('severity: claim inside the defensible range matches', () => {
  const m = C.matchSeverity({ claimed: 'medium', scope: 'single_user', impactType: 'info_sensitive' });
  assert.equal(m.status, 'match');
  assert.equal(m.pass, true);
  assert.equal(m.rangeLabel, 'Low–Medium');
  assert.deepEqual(m.suggested, ['Low', 'Medium']);
});

test('severity: Critical with only self-impact is an overclaim blocker', () => {
  const m = C.matchSeverity({ claimed: 'critical', scope: 'self', impactType: 'takeover' });
  assert.equal(m.status, 'overclaimed');
  assert.equal(m.pass, false);
  assert.equal(m.rangeLabel, 'None');
  assert.equal(m.blockers.length, 1);
});

test('severity: underclaim and missing selections also block', () => {
  assert.equal(C.matchSeverity({ claimed: 'low', scope: 'full_system', impactType: 'rce' }).status, 'underclaimed');
  const missing = C.matchSeverity({ claimed: 'high', scope: '', impactType: '' });
  assert.equal(missing.complete, false);
  assert.equal(missing.blockers.length, 1);
});

test('severity: matrix covers every impact type x scope with a valid range', () => {
  for (const t of C.IMPACT_TYPES) {
    for (const s of C.IMPACT_SCOPES) {
      const [a, b] = C.SEVERITY_MATRIX[t.id][s.id];
      assert.ok(a >= 0 && b <= 4 && a <= b, t.id + '/' + s.id);
    }
  }
});

/* 4. Duplicate checklist ------------------------------------------------- */

test('duplicate: complete checklist with low risk passes', () => {
  assert.equal(C.evaluateDuplicate(good().duplicate).pass, true);
});

test('duplicate: unchecked item, short novelty, unset or high risk each block', () => {
  const variants = [
    (d) => { d.checks.root_cause = false; },
    (d) => { d.novelty = 'new bug'; },
    (d) => { d.risk = ''; },
    (d) => { d.risk = 'high'; }
  ];
  for (const v of variants) {
    const d = good().duplicate;
    v(d);
    const res = C.evaluateDuplicate(d);
    assert.equal(res.pass, false);
    assert.equal(res.blockers.length, 1);
  }
  const r = good();
  r.duplicate.risk = 'high';
  const ev = C.evaluate(r);
  assert.equal(ev.ready, false);
  assert.deepEqual(sections(ev), ['duplicate']);
});

/* 5. Redaction scan ------------------------------------------------------ */

// Synthetic values only. Provider-style prefixes are assembled at runtime so
// this file does not itself look like it contains a real credential.
const SYN = {
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGljLXNpZ25hdHVyZQ',
  bearer: 'synthToken0123456789abcdef',
  aws: 'AKIA' + 'IOSFODNN7EXAMPLE',
  password: 'Synthetic-Pass-123',
  cookie: 'FAKEsessVALUE000111222',
  email: 'test.user@example.test',
  phone: '+62 812-0000-1111',
  phoneLocal: '0812-0000-2222',
  stripe: 'sk_' + 'live_' + 'SYNTHETIC0000000000',
  gh: 'gh' + 'p_' + 'SYNTHETIC000000000000000000000000000',
  pkBody: 'MIISYNTHETICKEYBODYONLYFORTESTS',
  card: '4111 1111 1111 1111',
  nik: '3201011234567890'
};

function redactionText() {
  return [
    'Authorization: Bearer ' + SYN.bearer,
    'token jwt ' + SYN.jwt,
    'aws_access_key_id=' + SYN.aws,
    'password: ' + SYN.password,
    'Cookie: sessionid=' + SYN.cookie + '; theme=dark',
    'mail ' + SYN.email + ', hp ' + SYN.phone + ' / ' + SYN.phoneLocal,
    'stripe ' + SYN.stripe + ' gh ' + SYN.gh,
    '-----BEGIN ' + 'RSA PRIVATE KEY-----\n' + SYN.pkBody + '\n-----END ' + 'RSA PRIVATE KEY-----',
    'card ' + SYN.card + ' nik ' + SYN.nik,
    'url https://admin:' + SYN.password + '@internal.example.test/'
  ].join('\n');
}

test('redaction: detects every supported secret/PII type', () => {
  const res = C.scanRedaction([{ field: 'draft', label: 'Draf', text: redactionText() }]);
  const types = new Set(res.findings.map((f) => f.type));
  for (const t of ['bearer', 'jwt', 'aws_access_key', 'secret_assignment', 'cookie_header', 'email', 'phone',
    'provider_token', 'private_key', 'credit_card', 'national_id', 'url_credentials']) {
    assert.ok(types.has(t), 'missing ' + t);
  }
  assert.equal(res.findings.filter((f) => f.type === 'phone').length, 2);
  assert.equal(res.pass, false);
});

test('redaction: findings and blockers are masked, never the full secret', () => {
  const res = C.scanRedaction([{ field: 'draft', label: 'Draf', text: redactionText() }]);
  const serialized = JSON.stringify(res);
  for (const [k, v] of Object.entries(SYN)) {
    assert.ok(!serialized.includes(v), 'raw value leaked: ' + k);
  }
  const email = res.findings.find((f) => f.type === 'email');
  assert.equal(email.masked, 't***@e***.test');
  assert.match(res.findings.find((f) => f.type === 'jwt').masked, /^eyJh….*disamarkan/);
});

test('redaction: placeholders and clean text produce no findings', () => {
  const res = C.scanRedaction([{ field: 'f', label: 'f', text:
    'Authorization: Bearer [REDACTED]\npassword: <redacted>\ntoken=***\nCookie: sessionid=[REDACTED]\n' +
    'Timestamp 2025-01-15T10:22:40+07:00, invoice id 10452, HTTP 200.' }]);
  assert.equal(res.total, 0, JSON.stringify(res.findings));
});

test('redaction: maskSecretsInText replaces secrets with [REDACTED:type]', () => {
  const out = C.maskSecretsInText('key ' + SYN.aws + ' and ' + SYN.jwt);
  assert.equal(out, 'key [REDACTED:aws_access_key] and [REDACTED:jwt]');
});

test('redaction: a hit blocks the verdict', () => {
  const r = good();
  r.gate.q6.answer += ' Contact: ' + SYN.email;
  const ev = C.evaluate(r);
  assert.equal(ev.ready, false);
  assert.deepEqual(sections(ev), ['redaction']);
});

/* 6. Export gate --------------------------------------------------------- */

test('export: blocked report => DRAFT-NOT-READY in filename and header for md/txt/json', () => {
  const r = good();
  r.severity.claimed = 'critical';
  for (const fmt of ['md', 'txt', 'json']) {
    const ex = C.buildExport(r, fmt, { now: FIXED_NOW });
    assert.equal(ex.status, 'DRAFT-NOT-READY');
    assert.equal(ex.ready, false);
    assert.match(ex.filename, /^DRAFT-NOT-READY_/);
    assert.ok(ex.filename.endsWith('.' + fmt));
    const firstLine = ex.content.split('\n')[0];
    if (fmt === 'json') {
      const j = JSON.parse(ex.content);
      assert.equal(j.status, 'DRAFT-NOT-READY');
      assert.equal(j.watermark, 'DRAFT-NOT-READY');
      assert.ok(j.blockers.length >= 1);
      assert.match(ex.content.split('\n')[1], /"status": "DRAFT-NOT-READY"/);
    } else {
      assert.match(firstLine, /DRAFT-NOT-READY/);
      assert.match(ex.content, /Blocker \(1\)/);
      assert.match(ex.content, /Severity tidak cocok/);
    }
    assert.ok(!/STATUS: READY/.test(ex.content));
  }
});

test('export: passing report => READY in filename and header', () => {
  for (const fmt of ['md', 'txt', 'json']) {
    const ex = C.buildExport(good(), fmt, { now: FIXED_NOW });
    assert.equal(ex.status, 'READY');
    assert.equal(ex.ready, true);
    assert.match(ex.filename, /^READY_/);
    assert.ok(!ex.content.includes('DRAFT-NOT-READY'));
    if (fmt === 'json') { assert.equal(JSON.parse(ex.content).status, 'READY'); }
    else { assert.match(ex.content.split('\n')[0], /STATUS: READY/); }
  }
  assert.equal(C.buildExport(good(), 'md', { now: FIXED_NOW }).filename,
    'READY_sintetis-idor-on-get-v2-invoices-id-exposes-anothe_20250115-1030Z.md');
});

test('export: status is recomputed from the report, not trusted from the caller', () => {
  const r = clone(EX.bad.report);
  r.ready = true;
  r.verdict = 'READY';
  r.status = 'READY';
  const ex = C.buildExport(r, 'md', { now: FIXED_NOW });
  assert.equal(ex.status, 'DRAFT-NOT-READY');
});

test('export: blocked export masks secrets in the file content', () => {
  const r = good();
  r.draft += '\npassword=' + SYN.password + '\n' + SYN.jwt;
  for (const fmt of ['md', 'txt', 'json']) {
    const ex = C.buildExport(r, fmt, { now: FIXED_NOW });
    assert.equal(ex.status, 'DRAFT-NOT-READY');
    assert.ok(!ex.content.includes(SYN.password), fmt);
    assert.ok(!ex.content.includes(SYN.jwt), fmt);
    assert.ok(ex.content.includes('[REDACTED:jwt]'), fmt);
  }
});

/* 7. Synthetic examples ------------------------------------------------- */

test('examples: both are labeled SYNTHETIC/SINTETIS and use example.test only', () => {
  for (const key of ['good', 'bad']) {
    const e = EX[key];
    assert.match(e.label, /SINTETIS/);
    assert.match(e.report.title, /SINTETIS/);
    assert.match(e.report.draft, /SYNTHETIC/);
    const hosts = JSON.stringify(e.report).match(/[a-z0-9.-]+\.(?:com|net|org|io|id|co)\b/gi) || [];
    assert.deepEqual(hosts, [], 'non-example domains: ' + hosts.join(','));
  }
});

test('examples: good example passes every gate => READY', () => {
  const ev = C.evaluate(EX.good.report);
  assert.equal(ev.verdict, 'READY');
  assert.deepEqual(ev.blockers, []);
  for (const s of Object.values(ev.sections)) { assert.equal(s.pass, true); }
});

test('examples: bad example fails gate, EN+ID speculative, severity, duplicate and redaction', () => {
  const ev = C.evaluate(EX.bad.report);
  assert.equal(ev.verdict, 'NOT READY');
  const s = ev.sections;
  assert.equal(s.gate.pass, false);
  assert.ok(s.speculative.countByLang.en > 0);
  assert.ok(s.speculative.countByLang.id > 0);
  assert.equal(s.severity.status, 'overclaimed');
  assert.equal(s.duplicate.pass, false);
  assert.ok(s.redaction.total >= 5);
  for (const sec of ['gate', 'speculative', 'severity', 'duplicate', 'redaction']) {
    assert.ok(sections(ev).includes(sec), sec);
  }
  assert.equal(C.buildExport(EX.bad.report, 'md').status, 'DRAFT-NOT-READY');
});

test('meta: empty report is NOT READY', () => {
  const ev = C.evaluate(C.emptyReport());
  assert.equal(ev.ready, false);
  assert.ok(sections(ev).includes('meta'));
});
