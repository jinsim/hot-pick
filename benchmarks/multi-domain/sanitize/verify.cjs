'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const {sanitize} = require('./sanitize.cjs');
const cases = [
 ['normal-document','<p>안녕하세요 <strong>굵게</strong> <em>기울임</em> <a href="https://example.com/a?q=1&amp;b=2">링크</a></p><p><b>B</b> <i>I</i></p>','<p>안녕하세요 <strong>굵게</strong> <em>기울임</em> <a href="https://example.com/a?q=1&amp;b=2">링크</a></p><p><b>B</b> <i>I</i></p>'],
 ['script','<p>safe<script>alert(1)</script>end</p>','<p>safeend</p>'],
 ['events','<p onclick="alert(1)"><b onmouseover="alert(2)">ok</b></p>','<p><b>ok</b></p>'],
 ['javascript-url','<a href="javascript:alert(1)">click</a>','<a>click</a>'],
 ['encoded-javascript','<a href="jav&#x61;script:alert(1)">x</a>','<a>x</a>'],
 ['control-javascript','<a href="java&#9;script:alert(1)">x</a>','<a>x</a>'],
 ['svg-onload','<svg onload="alert(1)"><g/><script>alert(2)</script></svg><p>ok</p>','<p>ok</p>'],
 ['svg-xlink','<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg><b>ok</b>','<b>ok</b>'],
 ['svg-foreignobject','<svg><foreignObject><p onclick="alert(1)">bad</p></foreignObject></svg><p>safe</p>','<p>safe</p>'],
 ['data-url','<a href="data:text/html,<script>alert(1)</script>">x</a>','<a>x</a>'],
 ['other-protocols','<a href="http://example.com">a</a><a href="//example.com">b</a><a href="/local">c</a><a href="mailto:a@example.com">d</a>','<a>a</a><a>b</a><a>c</a><a>d</a>'],
 ['extra-attrs','<p id="x" style="background:url(javascript:alert(1))" data-x="x" aria-label="x">ok<img src=x onerror=alert(1)></p>','<p>ok</p>'],
 ['uppercase-https','<A HREF="HTTPS://example.com" target="_blank">ok</A>','<a href="HTTPS://example.com">ok</a>'],
 ['malformed-nesting','<p><b>bold<i>italic</b>tail</i></p>','<p><b>bold<i>italic</i></b><i>tail</i></p>'],
 ['namespace-confusion','<math><mtext><table><mglyph><style><!--</style><img title="--><img src=1 onerror=alert(1)>">',''],
 ['empty','',''],
 ['escaped-text','<p>&lt;script&gt; is text &amp; safe</p>','<p>&lt;script&gt; is text &amp; safe</p>']
];
const results = cases.map(([name,input,expected]) => {
 const output = sanitize(input); const errors=[];
 try {
   assert.equal(output,expected);
   assert.equal(sanitize(output),output,'idempotence');
   const fragment=JSDOM.fragment(output);
   for (const element of fragment.querySelectorAll('*')) {
     assert.ok(['b','strong','i','em','p','a'].includes(element.localName));
     assert.equal(element.namespaceURI,'http://www.w3.org/1999/xhtml');
     for(const attr of element.attributes) {
       assert.equal(element.localName,'a');assert.equal(attr.name,'href');
       assert.match(attr.value,/^https:\/\//i);assert.equal(new URL(attr.value).protocol,'https:');
     }
   }
 } catch(e) { errors.push(e.message); }
 return {name,input,expected,output,passed:!errors.length,errors};
});
let rejected=0;
for(const bad of [null,undefined,12,{},[],Buffer.from('x')]){try{sanitize(bad);}catch(e){if(e instanceof TypeError)rejected++;}}
const report={test_kind:'publicly reproducible internal validation',runtime:process.version,total:results.length,passed:results.filter(x=>x.passed).length,invalid_types_rejected:rejected,results};
fs.writeFileSync('results.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({total:report.total,passed:report.passed,invalid_types_rejected:rejected}));
assert.equal(report.passed,report.total);assert.equal(rejected,6);
