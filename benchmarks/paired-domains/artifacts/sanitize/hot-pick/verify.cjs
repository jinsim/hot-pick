const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const [command, ...args] = require('./runner.json').argv;
function run(input) {
  return spawnSync(command, args, { input, encoding: 'utf8' });
}

const cases = [
  ['', ''],
  ['<div><p>안녕 🌱 &amp; <b>bold <i>italic</i></b></p><p><em>é</em> <strong>強</strong></p></div>',
   '<p>안녕 🌱 &amp; <b>bold <i>italic</i></b></p><p><em>é</em> <strong>強</strong></p>'],
  ['<P ID="x" style="x" data-x="x" aria-label="x" href="https://example.org" onclick="x">Hi<img onerror=x></P>', '<p>Hi</p>'],
  ['&lt;svg&gt;<span> text </span><!--omit-->', '&lt;svg&gt; text '],
  ['<a HREF="HTTPS://example.org/한글?q=1&amp;x=2#ok" rel="x" target="x">link</a>',
   '<a href="HTTPS://example.org/한글?q=1&amp;x=2#ok">link</a>'],
  ['<section>before<option>choice</option><b>after', 'beforechoice<b>after</b>']
];
for (const tag of ['script', 'style', 'svg', 'math', 'template']) {
  cases.push(['a<' + tag + '><a href="https://example.org">omit</a></' + tag + '>b', 'ab']);
}
for (const href of ['javascript:void(0)', 'jav&#97;script:x', 'http://example.org', '//example.org',
  '/relative', '#frag', 'data:text/plain,x', 'https:example.org', 'https:///path', 'https://',
  'https://example.org:65536', 'https://example.org/a b', 'https://example.org/a&#9;b',
  'https://example.org/a&#10;b', 'https://example.org/\u007f', 'https://example.org/\u0085',
  'https://example.org/a&nbsp;b']) {
  cases.push(['<a href="' + href + '">keep</a>', '<a>keep</a>']);
}
for (const [html, expected] of cases) {
  const result = run(JSON.stringify({ html }));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { html: expected }, html);
}
const invalid = ['{', 'null', '{}', '{"html":null}', '{"html":1}', '{"html":[]}', '{"html":{}}'];
for (const input of invalid) {
  const result = run(input);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
}
console.log(JSON.stringify({ documentsPassed: cases.length, invalidInputsRejected: invalid.length }));
