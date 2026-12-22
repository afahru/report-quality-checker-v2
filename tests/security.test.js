'use strict';
// Static and runtime checks that the app cannot talk to the network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const APP_FILES = ['index.html', 'css/style.css', 'js/core.js', 'js/examples.js', 'js/app.js'];
const html = read('index.html');

function cspDirectives() {
  const m = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(m, 'CSP meta tag missing');
  const map = {};
  m[1].split(';').map((s) => s.trim()).filter(Boolean).forEach((d) => {
    const [name, ...vals] = d.split(/\s+/);
    map[name] = vals;
  });
  return { raw: m[1], map };
}

test('CSP: connect-src is \'none\' and default-src is \'self\'', () => {
  const { map } = cspDirectives();
  assert.deepEqual(map['connect-src'], ["'none'"]);
  assert.deepEqual(map['default-src'], ["'self'"]);
  assert.deepEqual(map['script-src'], ["'self'"]);
  assert.deepEqual(map['style-src'], ["'self'"]);
  assert.deepEqual(map['object-src'], ["'none'"]);
  assert.deepEqual(map['form-action'], ["'none'"]);
});

test('CSP: no external sources, wildcards or unsafe keywords', () => {
  const { raw } = cspDirectives();
  assert.doesNotMatch(raw, /https?:|wss?:|\*|unsafe-inline|unsafe-eval|unsafe-hashes/);
});

test('HTML: no inline scripts, inline styles, event handlers or external resources', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 3);
  for (const s of scripts) {
    assert.match(s[1], /src="js\/[a-z]+\.js"/);
    assert.equal(s[2].trim(), '', 'inline script found');
  }
  assert.doesNotMatch(html, /<style\b/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /(?:src|href)\s*=\s*"(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /<form\b/i);
});

test('source: no network, storage or dynamic-code APIs in any app file', () => {
  const forbidden = [
    /\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /RTCPeerConnection/,
    /importScripts/, /\bimport\s*\(/, /serviceWorker/, /\bnew\s+Worker\b/, /localStorage/, /sessionStorage/,
    /indexedDB/, /document\.cookie/, /\beval\s*\(/, /new\s+Function\b/, /window\.open\s*\(/, /\.submit\s*\(/,
    /\.innerHTML\b/, /\.outerHTML\b/, /insertAdjacentHTML/, /document\.write/, /\.src\s*=/, /@import/,
    /url\(\s*['"]?https?:/
  ];
  for (const f of APP_FILES) {
    const src = read(f);
    for (const re of forbidden) {
      assert.doesNotMatch(src, re, f + ' matches ' + re);
    }
  }
});

test('source: every URL in app files uses a reserved example domain', () => {
  for (const f of APP_FILES) {
    const urls = read(f).match(/\b(?:https?|wss?):\/\/[^\s"'<>)]+/gi) || [];
    for (const u of urls) {
      const host = new URL(u.replace(/[{}]/g, 'x')).hostname;
      assert.match(host, /(?:^|\.)example\.test$|\.invalid$|^localhost$/, f + ': ' + u);
    }
  }
});

test('runtime: core + examples run end-to-end without touching network globals', () => {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'];
  const saved = {};
  const calls = [];
  for (const n of names) {
    saved[n] = globalThis[n];
    globalThis[n] = function () { calls.push(n); throw new Error('network API used: ' + n); };
  }
  try {
    const modPaths = ['../js/core.js', '../js/examples.js'].map((p) => require.resolve(p));
    modPaths.forEach((p) => { delete require.cache[p]; });
    const C = require('../js/core.js');
    const EX = require('../js/examples.js');
    for (const k of ['good', 'bad']) {
      C.evaluate(EX[k].report);
      for (const fmt of ['md', 'txt', 'json']) { C.buildExport(EX[k].report, fmt); }
    }
  } finally {
    for (const n of names) { globalThis[n] = saved[n]; }
  }
  assert.deepEqual(calls, []);
});
