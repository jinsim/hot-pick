import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Catalog,describe} from '../skills/hot-pick/scripts/catalog.mjs';
async function fixture(t) {const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hot-pick-catalog-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const c=new Catalog({cache:dir,fetch:()=>{throw Error('Routing must never fetch');}});await fs.mkdir(c.root,{recursive:true});return c;}
const card=(id,text)=>({id,name:id,repo:'a/b',commit:'a'.repeat(40),blob_sha:'b'.repeat(40),license:'MIT',instructions:text,profile:describe(text),ready:true});
test('small edit routes locally by operation, without popularity overriding relevance',async t=>{const c=await fixture(t);await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{ui:card('ui','description: accessibility contrast keyboard\n# Improve focus'),scrape:card('scrape','description: scraping crawler framework')},trends:{},repositories:{}}));const r=await c.route({operations:[{intent:'버튼 키보드 포커스 수정',keywords:['keyboard','focus'],constraints:['preserve existing stack']}]});assert.equal(r.requests,0);assert.equal(r.operations[0].candidates[0].id,'ui');assert.equal(r.status,'candidates_only');assert.ok(await fs.stat(path.join(c.root,'traces',r.trace_id+'.json')));});
test('unknown task abstains, multiple operations get separate candidates',async t=>{const c=await fixture(t);await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{ui:card('ui','description: keyboard'),db:card('db','description: postgres')},trends:{}}));const r=await c.route({operations:[{intent:'a',keywords:['keyboard']},{intent:'b',keywords:['postgres']},{intent:'c',keywords:['nonexistent']}]});assert.deepEqual(r.operations.map(o=>o.candidates.map(c=>c.id)),[['ui'],['db'],[]]);});
test('semantic labels require matching version and literal evidence',async t=>{const c=await fixture(t);await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{ui:card('ui','description: keyboard')},trends:{}}));const file=path.join(c.root,'labels.json');const label={id:'ui',blob_sha:'b'.repeat(40),situations:['키보드 조작 수정'],inputs:[],outputs:[],constraints:[],evidence:['imagined capability']};await fs.writeFile(file,JSON.stringify([label]));await assert.rejects(c.label(file),/verbatim/);label.evidence=['keyboard'];await fs.writeFile(file,JSON.stringify([label]));await c.label(file);assert.equal((await c.state()).cards.ui.profile.semantic_review.situations[0],'키보드 조작 수정');});
test('incremental sync reuses unchanged descriptions and removes deleted skills',async t=>{const c=await fixture(t);let files=[{type:'blob',path:'skills/a/SKILL.md',sha:'b'.repeat(40),mode:'100644'}],calls=0;Object.assign(c.client,{resolve:async()=>({commit:'a'.repeat(40),license:'MIT'}),tree:async()=>files,blob:async()=>{calls++;return Buffer.from('---\nname: a\ndescription: keyboard\n---');}});const cfg={interval_seconds:600,repositories:['a/b'],trending:[],prewarm:false};await c.sync(cfg);assert.equal(calls,1);await c.sync(cfg);assert.equal(calls,1);files=[];c.client.resolve=async()=>({commit:'c'.repeat(40),license:'MIT'});await c.sync(cfg);assert.equal(Object.keys((await c.state()).cards).length,0);});
test('success cannot be recorded without artifact and check evidence',async t=>{const c=await fixture(t);await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{ui:card('ui','description: keyboard')},trends:{}}));const r=await c.route({operations:[{intent:'fix',keywords:['keyboard']}]});const f=path.join(c.root,'outcome.json');await fs.writeFile(f,JSON.stringify({trace_id:r.trace_id,decisions:[{id:'ui',status:'used',reason:'fit'}]}));await assert.rejects(c.record(f),/artifacts/);});
test('support-file changes invalidate prepared readiness without inventing semantic changes',async t=>{const c=await fixture(t);let sha='c'.repeat(40);Object.assign(c.client,{resolve:async()=>({commit:'a'.repeat(40),license:'MIT'}),tree:async()=>[{type:'blob',mode:'100644',path:'s/SKILL.md',sha:'b'.repeat(40)},{type:'blob',mode:'100644',path:'s/reference.md',sha}],blob:async()=>Buffer.from('---\nname: s\ndescription: focus\n---'),prepare:async()=>({entrypoint:'/prepared/SKILL.md'})});const cfg={interval_seconds:600,repositories:['a/b'],trending:[],prewarm:true};await c.sync(cfg);assert.equal((await c.state()).cards['a/b:s/SKILL.md'].ready,true);sha='d'.repeat(40);c.client.resolve=async()=>({commit:'e'.repeat(40),license:'MIT'});await c.sync({...cfg,prewarm:false});assert.equal((await c.state()).cards['a/b:s/SKILL.md'].ready,false);});
test('duplicate copies do not consume multiple candidate slots',async t=>{const c=await fixture(t);const a=card('a','description: keyboard focus'),b={...a,id:'b'};await c.publish({cards:{a,b},trends:{}});const r=await c.route({operations:[{intent:'focus',keywords:['keyboard','focus']}]});assert.equal(r.operations[0].candidates.length,1);});

test('compact routing saves one pinned evidence record across operations', async t => {
  const c = await fixture(t);
  const a = {
    ...card('a/b:focus/SKILL.md', 'description: keyboard focus ' + '한'.repeat(250) +
      '\nUse only with native buttons.\n# Focus\nFull instructions are private to the cache.'),
    skill_path: 'focus/SKILL.md',
    entrypoint: '/prepared/focus/SKILL.md',
    source: 'https://github.com/a/b/blob/' + 'a'.repeat(40) + '/focus/SKILL.md',
    checked_at: '2026-11-07T00:00:00Z',
    stars: 200,
  };
  a.profile.semantic_review = {
    blob_sha: a.blob_sha, situations: ['키보드 포커스'], inputs: [], outputs: [],
    constraints: ['Native buttons only'], evidence: ['Use only with native buttons.'],
  };
  const trend = 'https://github.com/trending?since=weekly';
  const state = {cards: {[a.id]: a}, trends: {[trend]: {checked_at:a.checked_at, repositories:[
    {repo:a.repo, since:'weekly', rank:1, language_filter:'javascript'}
  ]}}};
  await c.publish(state);
  const task = {operations: [
    {intent:'키보드 포커스', keywords:['키보드','포커스'], constraints:['Keep the existing stack']},
    {intent:'focus', keywords:['keyboard','focus']},
  ]};
  const compact = await c.route(task);
  const candidate = compact.operations[0].candidates[0];
  assert.equal(candidate.id, a.id);
  assert.equal(candidate.commit, a.commit);
  assert.equal(candidate.license, a.license);
  assert.equal(candidate.ready, true);
  assert.equal(candidate.reviewed, true);
  assert.equal(candidate.description_truncated, true);
  assert.equal([...candidate.description].length, 240);
  assert.deepEqual(candidate.matched_terms, ['키보드','포커스']);
  assert.deepEqual(compact.operations[0].constraints, ['Keep the existing stack']);
  assert.deepEqual(candidate.trending,{since:'weekly',rank:1,language_filter:'javascript'});
  for (const field of ['profile','entrypoint','stars','instructions']) assert.ok(!Object.hasOwn(candidate, field));
  const expanded = await c.route(task, null, null, true);
  const tracePath = path.join(c.root,'traces',compact.trace_id+'.json');
  const trace = await fs.readFile(tracePath,'utf8');
  assert.deepEqual(Object.keys(JSON.parse(trace).evidence), [a.id]);
  assert.ok(!trace.includes('Full instructions are private'));

  await c.publish({cards: {}, trends: {}});
  const {candidate: detail} = await c.detail(compact.trace_id, a.id);
  assert.deepEqual(detail.profile, a.profile);
  assert.equal(detail.source, a.source);
  assert.equal(detail.blob_sha, a.blob_sha);
  assert.equal(detail.path, a.skill_path);
  assert.equal(detail.entrypoint, a.entrypoint);
  assert.deepEqual(detail.trending, [
    {repo:a.repo, since:'weekly', rank:1, language_filter:'javascript', source:trend, checked_at:a.checked_at}
  ]);
  const {popularity: expandedPopularity, ...expandedCandidate}=expanded.operations[0].candidates[0];
  assert.equal(expandedPopularity.policy,candidate.popularity.policy);
  assert.ok(Math.abs(expandedPopularity.score-candidate.popularity.score)<0.001);
  assert.deepEqual(expandedCandidate, {
    ...detail, matched_terms:candidate.matched_terms, retrieval_score:candidate.retrieval_score
  });
  await assert.rejects(c.detail(compact.trace_id,'__proto__'),/Candidate not found/);
  await assert.rejects(c.detail('../index.json',a.id),/TRACE_ID/);
  await assert.rejects(c.detail('b'.repeat(36),a.id),/trace not found/);

  c.client.readSource=async()=>({repo:a.repo,commit:a.commit,blob_sha:a.blob_sha,text:a.instructions});
  await c.open(compact.trace_id,a.id);
  const outcome = path.join(c.root,'outcome.json');
  await fs.writeFile(outcome, JSON.stringify({trace_id:compact.trace_id, decisions:[
    {id:a.id, status:'used', reason:'Checked pinned source', artifacts:['index.html'], checks:['Focus test passed'], applications:[{instruction:'Use only with native buttons.',artifact:'index.html',change:'Use a native button',check:'Focus test passed'}]}
  ]}));
  assert.equal((await c.record(outcome)).recorded, true);
  assert.deepEqual((await c.detail(compact.trace_id,a.id)).candidate, detail);
});

test('missing catalog and catalog without matches are distinct', async t => {
  const c = await fixture(t);
  const task = {operations:[{intent:'focus',keywords:['keyboard','focus']}]};
  assert.equal((await c.route(task)).status, 'empty_catalog');
  const a = card('a','description: postgres');
  await c.publish({cards:{a},trends:{}});
  assert.equal((await c.route(task)).status, 'no_matches');
});

test('detail reads legacy inline profiles without inventing pins', async t => {
  const c = await fixture(t);
  const trace = 'b'.repeat(36);
  const candidate = {id:'a/b:SKILL.md',commit:'a'.repeat(40),profile:describe('description: keyboard')};
  const alternate = {id:'a/b:alt/SKILL.md',commit:'c'.repeat(40),profile:describe('Use this only with keyboard input.')};
  const tracePath = path.join(c.root,'traces',trace+'.json');
  await fs.mkdir(path.dirname(tracePath));
  await fs.writeFile(tracePath,JSON.stringify({operations:[{candidates:[candidate,alternate]}]}));
  assert.deepEqual((await c.detail(trace,candidate.id)).candidate, candidate);
  const batch = await c.detail(trace,alternate.id,candidate.id);
  assert.deepEqual(batch.candidates.map(c=>[c.id,c.commit]),[
    [alternate.id,alternate.commit], [candidate.id,candidate.commit],
  ]);
  assert.deepEqual(batch.candidates[0].profile.excerpts,[[1,'Use this only with keyboard input.']]);
  assert.ok(batch.candidates.every(c=>!Object.hasOwn(c,'blob_sha')));
});
test('popularity breaks relevance ties but cannot promote weaker matches',async t=>{
 const c=await fixture(t);const date=new Date().toISOString();
 const make=(id,text,stars)=>({...card(id,text),repo:id+'/repo',stars,checked_at:date});
 const strong=make('strong','description: keyboard focus accessibility',1);
 const hot=make('hot','description: keyboard focus',10000);
 const cold=make('cold','description: keyboard focus',10000);
 await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{strong,hot,cold},trends:{weekly:{checked_at:date,repositories:[{repo:hot.repo,since:'weekly',rank:1,period_stars:1000,total_stars:10000}]}}}));
 const r=await c.route({operations:[{intent:'keyboard fix',keywords:['keyboard','focus','accessibility']}]});
 assert.deepEqual(r.operations[0].candidates.map(x=>x.id),['strong','hot','cold']);
});
test('explicit task filters reject domain mismatch and diversify repositories',async t=>{
 const c=await fixture(t);
 const a={...card('a','description: ranking scoring ads'),repo:'ads/one'};
 const b={...card('b','description: ranking scoring statistics'),repo:'stats/one'};
 const d={...card('d','description: ranking scoring statistics'),repo:'stats/one'};
 const e={...card('e','description: ranking scoring statistics'),repo:'stats/two'};
 await fs.writeFile(path.join(c.root,'index.json'),JSON.stringify({cards:{a,b,d,e},trends:{}}));
 const task={operations:[{intent:'rank statistically',keywords:['ranking','scoring','statistics'],required_keywords:['statistics'],min_coverage:1,max_per_repo:1,exclude_repos:['STATS/TWO']}]};
 const r=await c.route(task);assert.equal(r.operations[0].candidates.length,1);assert.equal(r.operations[0].candidates[0].id,'b');assert.equal(r.operations[0].eligible_candidates,2);
 task.operations[0].required_keywords=['nonexistent'];assert.equal((await c.route(task)).status,'no_matches');
});
test('invalid routing controls fail explicitly',async t=>{const c=await fixture(t);for(const bad of [{min_coverage:2},{min_coverage:'1'},{max_per_repo:0},{required_keywords:'python'},{exclude_repos:[null]}])await assert.rejects(c.route({operations:[{intent:'x',keywords:['x'],...bad}]}));});
test('unchanged source refreshes legacy folded descriptions without fetching inventory',async t=>{
 const c=await fixture(t),commit='a'.repeat(40),blob_sha='b'.repeat(40),id='a/b:SKILL.md';
 const instructions='---\nname: test\ndescription: >-\n  Exact decimal CSV\n  validation\n---';
 const review={blob_sha,evidence:['Exact decimal CSV'],situations:['money'],inputs:[],outputs:[],constraints:[]};
 await c.publish({schema:1,updated_at:null,cards:{[id]:{id,repo:'a/b',name:'test',commit,blob_sha,instructions,profile:{...describe(instructions),description:'>-',extractor_version:1,semantic_review:review}}},repositories:{'a/b':{commit,inventory_complete:true}},trends:{}});
 Object.assign(c.client,{resolve:async()=>({commit,license:'MIT',stars:100}),tree:()=>assert.fail('unchanged source should use cached instructions')});
 await c.sync({interval_seconds:600,repositories:['a/b'],trending:[],include_observed:false});
 const profile=(await c.state()).cards[id].profile;assert.equal(profile.description,'Exact decimal CSV validation');assert.equal(profile.extractor_version,2);assert.deepEqual(profile.semantic_review,review);
});

test('missing domain terms explain abstention and fallback searches only explicit public queries',async t=>{
 const c=await fixture(t);await c.publish({cards:{ui:card('ui','description: keyboard focus')},trends:{}});
 const task={operations:[{intent:'private original request',keywords:['phoneme'],required_keywords:['phoneme'],discovery_queries:['phonological features']},{intent:'second need',keywords:['articulatory'],required_keywords:['articulatory'],discovery_queries:['phonological features']},{intent:'covered',keywords:['keyboard'],discovery_queries:['must never search']}]};
 const r=await c.route(task);assert.deepEqual(r.operations[0].diagnostic.missing_required_terms,['phoneme']);assert.deepEqual(r.operations[0].keywords,['phoneme']);
 const calls=[];c.client.discover=async q=>{calls.push(q);return {candidates:[{repo:'dmort27/panphon',license:'MIT',trending:null}],trending_source:'https://github.com/trending?since=weekly'};};
 await c.discoverMissing(r,task);assert.deepEqual(calls,['phonological features']);assert.equal(r.operations[0].candidates.length,0);assert.equal(r.operations[0].discovery.candidates[0].id,'dmort27/panphon');assert.equal(r.operations[0].discovery.catalog_filters_relaxed,false);assert.deepEqual(r.coverage,{catalog_matched:1,discovery_leads:2,unresolved:0});
 const saved=JSON.parse(await fs.readFile(path.join(c.root,'traces',r.trace_id+'.json')));assert.equal(saved.operations[0].discovery.status,'inspection_required');
 const f=path.join(c.root,'outcome.json');const decision={id:'dmort27/panphon',status:'used',reason:'Applied verified data',artifacts:['result.json'],checks:['comparison verified']};await fs.writeFile(f,JSON.stringify({trace_id:r.trace_id,decisions:[decision]}));await assert.rejects(c.record(f),/source.commit/);
 decision.source={repo:'dmort27/panphon',commit:'a'.repeat(40)};await fs.writeFile(f,JSON.stringify({trace_id:r.trace_id,decisions:[decision]}));assert.equal((await c.record(f)).recorded,true);
});
test('fallback without public queries does not transmit intent; failures and exclusions stay explicit',async t=>{
 const c=await fixture(t);await c.publish({cards:{ui:card('ui','description: keyboard')},trends:{}});
 const task={operations:[{intent:'private',keywords:['phoneme']}]};const r=await c.route(task);c.client.discover=()=>{throw Error('must not search');};await c.discoverMissing(r,task);assert.equal(r.operations[0].discovery.status,'needs_public_queries');
 task.operations[0].discovery_queries=['phonetics'];const failing=await c.route(task);await c.discoverMissing(failing,task);assert.equal(failing.operations[0].discovery.searches[0].error,'discovery_failed');assert.equal(failing.status,'no_matches');
 task.operations[0].exclude_repos=['DMORT27/PANPHON'];const filtered=await c.route(task);c.client.discover=async()=>({candidates:[{repo:'dmort27/panphon',license:'MIT'},{repo:'x/y',license:null}]});await c.discoverMissing(filtered,task);assert.equal(filtered.operations[0].discovery.candidates.length,1);assert.equal(filtered.operations[0].discovery.candidates[0].id,'x/y');assert.equal(filtered.operations[0].discovery.candidates[0].license_review_required,true);
});
test('fallback is bounded before any search and rejects malformed public queries',async t=>{
 const c=await fixture(t);let calls=0;c.client.discover=async()=>{calls++;};
 for(const queries of [['a','b','c'],[null],['x'.repeat(201)]]){const task={operations:[{intent:'x',keywords:['absent'],discovery_queries:queries}]};await assert.rejects(c.discoverMissing(await c.route(task),task),/discovery_queries/);}
 const task={operations:Array.from({length:5},(_,i)=>({intent:'x',keywords:['absent'],discovery_queries:['q'+i]}))};await assert.rejects(c.discoverMissing(await c.route(task),task),/four/);assert.equal(calls,0);
});

test('reviewed false positives resume in one trace and outcome events preserve prior rejections',async t=>{
 const c=await fixture(t);await c.publish({cards:{ui:card('ui','description: point boundary keyboard')},trends:{}});
 const task={operations:[{intent:'geospatial boundaries',keywords:['point','boundary'],constraints:['holes'],discovery_queries:['geospatial engine']}]};const r=await c.route(task);
 c.client.discover=async()=>({candidates:[{repo:'geo/engine',license:'MIT'}]});
 await assert.rejects(c.resumeDiscovery(r.trace_id,task),/Review and reject/);
 const file=path.join(c.root,'event.json');await fs.writeFile(file,JSON.stringify({trace_id:r.trace_id,decisions:[{id:'ui',status:'rejected',reason:'UI guidance does not address GeoJSON geometry',assessment:{axis:'domain_mismatch',evidence:'point boundary keyboard'}}]}));await c.record(file);
 const resumed=await c.resumeDiscovery(r.trace_id,task);assert.equal(resumed.trace_id,r.trace_id);assert.equal(resumed.status,'discovery_candidates_only');assert.equal(resumed.operations[0].discovery.reason,'all_catalog_candidates_rejected');assert.equal(resumed.evidence,undefined);
 await fs.writeFile(file,JSON.stringify({trace_id:r.trace_id,decisions:[{id:'geo/engine',status:'used',source:{repo:'geo/engine',commit:'c'.repeat(40)},reason:'applied',artifacts:['result.json'],checks:['holes excluded']}]}));await c.record(file);
 const saved=JSON.parse(await fs.readFile(path.join(c.root,'traces',r.trace_id+'.json')));assert.deepEqual(saved.host_reported_outcome.decisions.map(d=>d.status),['rejected','used']);assert.ok(saved.evidence.ui);
 await assert.rejects(c.resumeDiscovery(r.trace_id,{operations:[{...task.operations[0],constraints:['different task']}]}),/preserve original/);
});
test('implementation follow-up keeps useful guidance and verifies licenses classified as unknown by GitHub',async t=>{
 const c=await fixture(t);await c.publish({cards:{guide:card('guide','description: html sanitizer guidance')},trends:{}});
 const task={operations:[{intent:'sanitize rich text',keywords:['html','sanitizer'],discovery_queries:['html sanitizer']}]};const r=await c.route(task);
 c.client.discover=async()=>({candidates:[{repo:'x/library',license:'NOASSERTION'}]});
 task.operations[0].discovery_reason='Guidance lacks a runnable sanitizer';const resumed=await c.resumeDiscovery(r.trace_id,task);assert.equal(resumed.operations[0].candidates[0].id,'guide');assert.equal(resumed.operations[0].discovery.reason,task.operations[0].discovery_reason);
 const event={trace_id:r.trace_id,decisions:[{id:'x/library',status:'used',source:{repo:'x/library',commit:'c'.repeat(40)},reason:'Applied',artifacts:['result'],checks:['passed']}]},file=path.join(c.root,'event.json');await fs.writeFile(file,JSON.stringify(event));await assert.rejects(c.record(file),/license_review/);
 event.decisions[0].license_review={license:'BSD-3-Clause',evidence:'https://github.com/x/library/blob/'+ 'c'.repeat(40)+'/LICENCE'};await fs.writeFile(file,JSON.stringify(event));assert.equal((await c.record(file)).recorded,true);
 // Query refinement retains provenance of previously discovered candidates, without flooding response.
 task.operations[0].discovery_queries=['another public query'];c.client.discover=async()=>({candidates:[{repo:'new/lib',license:'MIT'}]});await c.resumeDiscovery(r.trace_id,task);assert.equal((await c.record(file)).recorded,true);
});

test('skills and implementation needs coexist without rejecting useful guidance',async t=>{
 const c=await fixture(t);await c.publish({cards:{guide:card('guide','description: accessibility keyboard focus')},trends:{}});
 const task={operations:[{intent:'Accessible widget',keywords:['keyboard','focus'],guidance_need:{gap:'Interaction and keyboard decisions',expected_change:'Native semantics and verified focus'},implementation_required:true,discovery_queries:['accessible widget library']}]};
 const r=await c.route(task);c.client.discover=async()=>({candidates:[{repo:'ui/widget',license:'MIT'}]});await c.discoverMissing(r,task);
 assert.equal(r.operations[0].candidates[0].kind,'skill_guidance');assert.equal(r.operations[0].discovery.reason,'implementation_required');assert.equal(r.operations[0].candidates[0].id,'guide');assert.equal(r.operations[0].guidance_need.gap,task.operations[0].guidance_need.gap);
 const candidate=JSON.parse(await fs.readFile(path.join(c.root,'traces',r.trace_id+'.json'))).evidence.guide;
 c.client.readSource=async()=>({commit:candidate.commit,blob_sha:candidate.blob_sha,text:'Use native buttons.'});await c.open(r.trace_id,'guide');
 const file=path.join(c.root,'both.json');await fs.writeFile(file,JSON.stringify({trace_id:r.trace_id,decisions:[{id:'guide',status:'used',reason:'Keyboard guidance',artifacts:['page.html'],checks:['Keyboard passed'],applications:[{instruction:'Use native buttons.',artifact:'page.html',change:'Native button semantics',check:'Keyboard passed'}]},{id:'ui/widget',status:'used',reason:'Runtime widget',source:{repo:'ui/widget',commit:'c'.repeat(40)},artifacts:['page.html'],checks:['Keyboard passed']}]}));
 const outcome=await c.record(file);assert.equal(outcome.contributions.skills.length,1);assert.equal(outcome.contributions.projects.length,1);
 const resumed=await c.resumeDiscovery(r.trace_id,task);assert.equal(resumed.instruction_reads,undefined);assert.equal(resumed.host_reported_outcome,undefined);assert.equal(resumed.contributions,undefined);assert.equal(JSON.stringify(resumed).includes('Use native buttons.'),false);
 await assert.rejects(c.resumeDiscovery(r.trace_id,{operations:[{...task.operations[0],guidance_need:{gap:'different',expected_change:'different'}}]}),/preserve/);
 for(const bad of [{guidance_need:{}},{guidance_need:{gap:'x',expected_change:''}},{implementation_required:'yes'}])await assert.rejects(c.route({operations:[{intent:'x',keywords:['focus'],...bad}]}));
});
test('opened skill pins and literal application mappings are required; summaries distinguish libraries and skills',async t=>{
 const c=await fixture(t),a={...card('guide','description: keyboard focus\nUse native buttons.'),skill_path:'SKILL.md'};await c.publish({cards:{guide:a},trends:{'https://github.com/trending?since=weekly':{checked_at:'2026-12-01T00:00:00Z',repositories:[{repo:a.repo,since:'weekly',rank:3}]}}});
 const r=await c.route({operations:[{intent:'Fix keyboard access',keywords:['keyboard','focus']}]});let reads=0;
 c.client.readSource=async()=>{reads++;return {repo:a.repo,commit:a.commit,blob_sha:a.blob_sha,text:a.instructions};};
 const file=path.join(c.root,'outcome.json'),event={trace_id:r.trace_id,decisions:[{id:'guide',status:'used',reason:'Use native semantics',artifacts:['page.html'],checks:['Keyboard passed']}]};
 const write=()=>fs.writeFile(file,JSON.stringify(event));await write();await assert.rejects(c.record(file),/catalog-open/);
 await c.open(r.trace_id,'guide');await c.open(r.trace_id,'guide');assert.equal(reads,1);await assert.rejects(c.record(file),/applications/);
 const d=event.decisions[0];d.applications=[{instruction:'Invented instruction',artifact:'page.html',change:'Native button',check:'Keyboard passed'}];await write();await assert.rejects(c.record(file),/literal quote/);
 d.applications[0].instruction='Use native buttons.';d.applications[0].artifact='unlisted.html';await write();await assert.rejects(c.record(file),/recorded artifact/);
 d.applications[0].artifact='page.html';await write();const out=await c.record(file);assert.equal(out.contributions.skills[0].application_count,1);assert.equal(out.contributions.skills[0].trending[0].rank,3);assert.equal(out.contributions.skills[0].applications,undefined);assert.equal(out.contributions.projects.length,0);
 const tracePath=path.join(c.root,'traces',r.trace_id+'.json'),saved=JSON.parse(await fs.readFile(tracePath));saved.instruction_reads.guide.text+=' corrupted';await fs.writeFile(tracePath,JSON.stringify(saved));await assert.rejects(c.record(file),/checksum/);
});
test('guidance cannot be rejected solely for missing runtime; unhelpfulness needs source review',async t=>{
 const c=await fixture(t),a={...card('guide','description: security hardening\nUse an allowlist.'),skill_path:'SKILL.md'};await c.publish({cards:{guide:a},trends:{}});
 const r=await c.route({operations:[{intent:'Safe input',keywords:['security','hardening']}]});const file=path.join(c.root,'event.json'),d={id:'guide',status:'rejected',reason:'Does not ship a sanitizer',assessment:{axis:'missing_runtime',evidence:'security hardening'}};
 const write=()=>fs.writeFile(file,JSON.stringify({trace_id:r.trace_id,decisions:[d]}));await write();await assert.rejects(c.record(file),/not a guidance rejection axis/);
 d.assessment={axis:'guidance_not_helpful',evidence:'Use an allowlist.'};await write();await assert.rejects(c.record(file),/Read pinned/);
 c.client.readSource=async()=>({commit:a.commit,blob_sha:a.blob_sha,text:a.instructions});await c.open(r.trace_id,'guide');d.reason='The requested policy already fully specifies the allowlist and checks';await write();assert.equal((await c.record(file)).recorded,true);
});
test('catalog-open rejects mismatched blobs and preserves old trace compatibility',async t=>{
 const c=await fixture(t),a={...card('guide','description: keyboard focus'),skill_path:'SKILL.md'};await c.publish({cards:{guide:a},trends:{}});const r=await c.route({operations:[{intent:'Focus',keywords:['keyboard','focus']}]});
 c.client.readSource=async()=>({commit:a.commit,blob_sha:'c'.repeat(40),text:a.instructions});await assert.rejects(c.open(r.trace_id,'guide'),/pin mismatch/);
 const p=path.join(c.root,'traces',r.trace_id+'.json'),saved=JSON.parse(await fs.readFile(p));delete saved.selection_schema;await fs.writeFile(p,JSON.stringify(saved));
 const file=path.join(c.root,'event.json');await fs.writeFile(file,JSON.stringify({trace_id:r.trace_id,decisions:[{id:'guide',status:'used',reason:'Legacy caller',artifacts:['file'],checks:['check']}]}));const old=await c.record(file);assert.equal(old.contributions.skills[0].instruction_mapping_verified,false);
});

test('an excluded repository is removed from restored inventory and does not get collected again', async t => {
  const c = await fixture(t);
  const repo = 'example/excluded';
  const url = 'https://github.com/trending?since=weekly';
  await c.publish({schema:1,cards:{old:{...card('old','description: focus'),repo}},
    repositories:{[repo]:{}},trends:{}});
  c.client.trending=async()=>({source:url,data_checked_at:'2026-12-20T00:00:00Z',
    repositories:[{repo:'Example/Excluded',rank:1}]});
  c.client.resolve=async()=>assert.fail('Excluded repository must not be requested');
  await c.sync({interval_seconds:1800,repositories:[repo],exclude_repositories:[repo],trending:[{since:'weekly'}]});
  const state=await c.state();
  assert.deepEqual(state.cards,{});
  assert.deepEqual(state.repositories,{});
  assert.deepEqual(state.trends[url].repositories,[]);
});

test('a broad web rendering hit does not suppress discovery for a separate model authoring operation', async t => {
  const c = await fixture(t);
  const viewer = card('web-glb', 'description: Load GLB models in a web renderer with a camera\n# Use Blender modeling references');
  await c.publish({cards:{viewer},trends:{}});
  const task = {operations:[
    {intent:'Turn art into an editable 3D model',keywords:['blender','model','models','glb','camera'],
      guidance_need:{gap:'Author the mesh',expected_change:'Editable model and GLB',required_signals:[['blender','bpy'],['model','modeling']]},
      discovery_queries:['blender game skills in:name']},
    {intent:'Verify integration at a fixed camera',keywords:['web','renderer','camera'],
      guidance_need:{gap:'Load and compare the asset',expected_change:'Matched camera renders',required_signals:[['renderer','web'],['camera']]},
      discovery_queries:['must not be searched']}
  ]};
  const routed=await c.route(task);
  const queries=[];
  c.client.discover=async query=>{queries.push(query);return {candidates:[{repo:'artist/model-skill',license:'MIT'}]}};
  const result=await c.discoverMissing(routed,task);
  assert.deepEqual(queries,['blender game skills in:name']);
  assert.equal(result.operations[0].diagnostic.broader_matches,1);
  assert.equal(result.operations[0].discovery.reason,'specialist_guidance_missing');
  assert.equal(result.operations[0].discovery.candidates[0].repo,'artist/model-skill');
  assert.equal(result.operations[1].candidates[0].id,'web-glb');
  assert.equal(result.operations[1].discovery,undefined);
  await assert.rejects(c.route({operations:[{...task.operations[0],guidance_need:{gap:'a',expected_change:'b',required_signals:[['two words']]}}]}),/required_signals/);
  const changed=structuredClone(task);
  changed.operations[0].guidance_need.required_signals[0]=['mesh'];
  await assert.rejects(c.resumeDiscovery(routed.trace_id,changed),/preserve original/);
});

test('GitHub skill uses require registering the pinned entrypoint and recording literal applied instructions', async t => {
  const c=await fixture(t), repo='artist/model-skill', ref='e'.repeat(40), file='skills/model/SKILL.md';
  const task={operations:[{intent:'Model a cabin',keywords:['cabin'],discovery_queries:['modellng']}]};
  const routed=await c.route(task);
  c.client.discover=async()=>({candidates:[{repo,license:null}]});
  await c.discoverMissing(routed,task);
  await assert.rejects(c.open(routed.trace_id,'other/repo',{ref,file}),/not discovered/);
  await assert.rejects(c.open(routed.trace_id,repo,{ref:'main',file}),/FULL_SHA/);
  const instruction='Render a fixed-camera silhouette before detailed materials.';
  let reads=0;
  c.client.readSource=async()=>{reads++;return {repo,path:file,commit:ref,blob_sha:'f'.repeat(40),text:'---\nname: model\ndescription: Create Blender meshes.\n---\n'+instruction}};
  const candidate=await c.open(routed.trace_id,repo,{ref,file});
  assert.equal(candidate.id,`${repo}:${file}`);
  assert.equal((await c.open(routed.trace_id,repo,{ref,file})).cached,true);
  assert.equal(reads,1);

  const outcome=path.join(c.root,'outcome.json');
  const decision={id:candidate.id,status:'used',reason:'Create architectural definitions',artifacts:['scene.glb'],checks:['Roundtrip passed'],applications:[
    {instruction,artifact:'scene.glb',change:'Reviewed the building silhouette first',check:'Roundtrip passed'}
  ]};
  const write=()=>fs.writeFile(outcome,JSON.stringify({trace_id:routed.trace_id,decisions:[decision]}));
  await write();
  await assert.rejects(c.record(outcome),/license_review/);
  decision.license_review={license:'MIT',evidence:`https://github.com/${repo}/blob/${ref}/LICENSE`};
  decision.applications[0].instruction='not in skill';
  await write();
  await assert.rejects(c.record(outcome),/literal quote/);
  decision.applications[0].instruction=instruction;
  await write();
  const result=await c.record(outcome);
  assert.equal(result.contributions.skills[0].origin,'github_discovery');
  assert.equal(result.contributions.skills[0].application_count,1);
  assert.equal(result.contributions.projects.length,0);
});
