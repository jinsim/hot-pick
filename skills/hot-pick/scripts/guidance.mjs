// Structural evidence checks. Semantic usefulness and execution remain caller-owned.
const nonempty=(x,max=1000)=>typeof x==='string'&&!!x.trim()&&x.length<=max;
export function guidanceNeed(op){
 if(op.implementation_required!==undefined&&typeof op.implementation_required!=='boolean')throw Error('implementation_required must be boolean');
 if(op.guidance_need===undefined)return undefined;
 const n=op.guidance_need;
 if(!n||!nonempty(n.gap,600)||!nonempty(n.expected_change,600))throw Error('guidance_need requires concise gap and expected_change');
 const signals=n.required_signals;
 if(signals!==undefined&&(!Array.isArray(signals)||!signals.length||signals.length>4||signals.some(
  group=>!Array.isArray(group)||!group.length||group.length>6||group.some(term=>!nonempty(term,64)||!/^[\p{L}\p{N}]+$/u.test(term))
 )))throw Error('guidance_need.required_signals needs 1–4 groups of 1–6 single-word alternatives');
 return {gap:n.gap,expected_change:n.expected_change,...(signals?{required_signals:signals.map(group=>[...new Set(group.map(term=>term.toLowerCase()))])}:{})};
}

export function matchesGuidance(terms, signals) {
 return !signals || signals.every(group=>group.some(term=>terms.has(term)));
}
export function verifySkillDecision(d,candidate,read){
 if(d.status==='rejected'){
  const a=d.assessment;
  const axes=['domain_mismatch','stack_mismatch','constraint_conflict','license','already_covered','guidance_not_helpful'];
  if(!a||!axes.includes(a.axis)||!nonempty(a.evidence))throw Error('Skill rejection requires assessment.axis and source evidence; lack of runtime is not a guidance rejection axis');
  if(['already_covered','guidance_not_helpful'].includes(a.axis)&&!read)throw Error('Read pinned skill instructions with catalog-open before judging its guidance redundant or unhelpful');
  const source=[candidate.profile?.description||'',read?.text||''].join('\n');
  if(!source.includes(a.evidence))throw Error('Skill rejection evidence must be a literal source passage');
  return;
 }
 if(!read||read.commit!==candidate.commit||read.blob_sha!==candidate.blob_sha)throw Error('Used skill requires a matching catalog-open source receipt');
 if(!Array.isArray(d.artifacts)||!Array.isArray(d.checks)||!d.artifacts.every(x=>nonempty(x))||!d.checks.every(x=>nonempty(x)))throw Error('Skill artifacts and checks must be arrays of nonempty strings');
 if(!Array.isArray(d.applications)||!d.applications.length||d.applications.length>8)throw Error('Used skill requires 1–8 instruction/artifact/change/check applications');
 for(const a of d.applications){
  if(!a||!['instruction','artifact','change','check'].every(k=>nonempty(a[k])))throw Error('Each skill application needs concise instruction, artifact, change and check');
  if(!read.text.includes(a.instruction))throw Error('Applied instruction must be a literal quote from the opened skill');
  if(!d.artifacts.includes(a.artifact)||!d.checks.includes(a.check))throw Error('Skill application must reference its recorded artifact and check');
 }
}
export function contributionSummary(trace,{compact=false}={}){
 const skills=[],projects=[];
 for(const d of trace.host_reported_outcome?.decisions||[]){
  if(d.status!=='used')continue;
  const c=trace.evidence?.[d.id];
  if(!c){projects.push({id:d.id,source:d.source});continue;}
  skills.push({id:d.id,repo:c.repo,commit:c.commit,source:c.source,...(c.discovery_repo?{origin:'github_discovery'}:{}),...(compact?{application_count:d.applications?.length||0}:{applications:d.applications||[]}),source_opened:!!trace.instruction_reads?.[d.id],instruction_mapping_verified:trace.selection_schema>=2||!!c.discovery_repo,trending:c.trending||[]});
 }
 return {skills,projects,trust:'Source quotes and artifact/check references are validated for new traces; effects are host-reported. Repository Trending is not individual skill usage.'};
}
