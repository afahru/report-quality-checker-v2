/*
 * SYNTHETIC examples only. Every host, account, token and value below is fake
 * (example.test domains, AWS's documented example key, made-up JWT).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.RQCExamples = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var good = {
    title: '[SINTETIS] IDOR on GET /v2/invoices/{id} exposes another user\'s invoice',
    draft: [
      '[SYNTHETIC EXAMPLE - all data is fake]',
      '',
      'Summary:',
      'The endpoint GET https://api.example.test/v2/invoices/{id} returns the invoice of any user when the',
      'numeric id is changed. The server checks that the session is authenticated but does not check that',
      'the invoice belongs to the requesting account.',
      '',
      'Steps to reproduce:',
      '1. Log in as test account A (attacker) and test account B (victim), both created by me.',
      '2. As B, create an invoice. The response contains id 10452.',
      '3. As A, send: GET /v2/invoices/10452 with Authorization: Bearer [REDACTED].',
      '4. The response is HTTP 200 and contains B\'s invoice: name "Test Victim B", billing address and line items.',
      '',
      'Observed: A reads B\'s invoice. Expected: HTTP 403 or 404.',
      'Impact demonstrated: one other user\'s invoice data (name, billing address, items) was read by A.',
      'I tested only with my two test accounts and stopped after confirming the issue.'
    ].join('\n'),
    gate: {
      q1: { status: 'pass', answer: 'GET https://api.example.test/v2/invoices/{id}, path parameter id. api.example.test is listed as in scope in the program policy.' },
      q2: { status: 'pass', answer: 'Two regular user accounts (A and B) that I registered myself. No admin role, no victim interaction.' },
      q3: { status: 'pass', answer: 'Log in as B, create invoice (id 10452). Log in as A, send GET /v2/invoices/10452 with A\'s session. Repeated 3 times with the same result.' },
      q4: { status: 'pass', answer: 'Observed: HTTP 200 with B\'s invoice JSON. Expected: HTTP 403/404 because the invoice belongs to B.' },
      q5: { status: 'pass', answer: 'A read B\'s invoice fields: full name, billing address and line items. Shown in evidence-02.png. No other users were accessed.' },
      q6: { status: 'pass', answer: 'evidence-01.png (B creates invoice, 2025-01-15T10:20:11Z), evidence-02.png (A reads it, 10:22:40Z), redacted HTTP log req-resp.txt.' },
      q7: { status: 'pass', answer: 'Program policy read on 2025-01-15. Only my own test accounts used, no automated scanning, no DoS, no real customer data touched.' }
    },
    severity: { claimed: 'medium', scope: 'single_user', impactType: 'info_sensitive' },
    duplicate: {
      checks: { searched_disclosed: true, root_cause: true, same_asset: true, not_variant: true, policy_checked: true },
      risk: 'low',
      novelty: 'No disclosed report or changelog entry mentions /v2/invoices. The known /v1/orders IDOR was fixed and has a different root cause (separate service).'
    }
  };

  var bad = {
    title: '[SINTETIS] Critical account takeover maybe',
    draft: [
      '[SYNTHETIC EXAMPLE - all data is fake]',
      '',
      'I think this could potentially lead to account takeover of every user. In theory an attacker',
      'should be able to steal sessions. This is probably critical.',
      '',
      'Catatan: mungkin juga berpotensi bocor data, seharusnya server menolak, kayaknya ini parah.',
      '',
      'My request:',
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMtdXNlciJ9.ZmFrZXNpZ25hdHVyZWZvcnRlc3Rz',
      'Cookie: sessionid=FAKEsess1onVALUE000111; theme=dark',
      'aws_access_key_id = AKIAIOSFODNN7EXAMPLE',
      'password=Hunter2-synthetic',
      'Contact victim: victim.user@example.test / +62 812-0000-1111'
    ].join('\n'),
    gate: {
      q1: { status: 'pass', answer: 'example.test' },
      q2: { status: 'unset', answer: '' },
      q3: { status: 'pass', answer: 'see above' },
      q4: { status: 'fail', answer: 'Diduga server tidak memvalidasi token, belum dicek ulang.' },
      q5: { status: 'pass', answer: 'Likely full account takeover of all users, secara teori.' },
      q6: { status: 'unset', answer: '' },
      q7: { status: 'unset', answer: '' }
    },
    severity: { claimed: 'critical', scope: 'self', impactType: 'takeover' },
    duplicate: {
      checks: { searched_disclosed: false, root_cause: false, same_asset: true, not_variant: false, policy_checked: false },
      risk: 'high',
      novelty: ''
    }
  };

  return {
    good: { id: 'good', label: 'SINTETIS — contoh BAIK (lulus semua gate)', report: good },
    bad: { id: 'bad', label: 'SINTETIS — contoh BURUK (gagal banyak gate)', report: bad }
  };
});
