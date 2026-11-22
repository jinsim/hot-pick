import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('./',import.meta.url);
const report=JSON.parse(await readFile(new URL('report.json',root)));
assert.equal(report.cases.length,3);
for(const c of report.cases){
 assert.match(c.source.commit,/^[a-f0-9]{40}$/);
 assert.equal(c.same_trace_used_recorded,true);
 for(const execution of [c.original_execution,c.coordinator_independent_replay]){
  assert.equal(execution.status,'checks_passed');assert.deepEqual(execution.source,c.source);
  assert.ok(execution.checks.length);assert.ok(execution.checks.every(x=>x.exit_code===0));
 }
 for(const f of [...c.published_files,...c.executed_artifact_hashes]){
  assert.ok(!f.path.startsWith('/')&&!f.path.split('/').includes('..'));
  const data=await readFile(new URL(f.path,root));
  assert.equal(createHash('sha256').update(data).digest('hex'),f.sha256,`${c.case}: ${f.path}`);
 }
}
const geo=JSON.parse(await readFile(new URL('geo/results.json',root)));
assert.equal(geo.total,224);assert.equal(geo.passed,224);assert.equal(geo.invalidInputChecks,5);
const html=JSON.parse(await readFile(new URL('sanitize/results.json',root)));
assert.equal(html.total,17);assert.equal(html.passed,17);assert.equal(html.invalid_types_rejected,6);
const before=JSON.parse(await readFile(new URL('calendar/before.json',root)));
const after=JSON.parse(await readFile(new URL('calendar/after.json',root)));
assert.equal(before.occurrences.length,4);assert.equal(after.occurrences.length,3);
assert.equal(before.occurrences[0].utc,'2026-03-01T14:00:00Z');
assert.equal(before.occurrences[1].utc,'2026-03-08T13:00:00Z');
console.log('Verified three recorded executions, published artifact hashes and functional output totals. This file does not re-execute upstream code or attest agent independence.');
