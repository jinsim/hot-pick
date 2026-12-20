import {guidanceNeed,matchesGuidance,verifySkillDecision,contributionSummary} from './guidance.mjs';
import {directDecision} from './task-decision.mjs';
import {skillDescription} from './frontmatter-description.mjs';
import {validateIndex,hash} from './catalog-index.mjs';
import {popularity} from './popularity.mjs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {publicSnapshot,catalogURL} from './catalog-snapshot.mjs';
import { OSS } from './oss.mjs';
import { parseSource, safePath } from './core.mjs';
const digest = x => crypto.createHash('sha256').update(x).digest('hex');
const words = s => String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const traceID = /^[a-f0-9-]{36}$/;
const load = async (p, fallback) => { try { return JSON.parse(await fs.readFile(p, 'utf8')); } catch(e) { if(e.code === 'ENOENT') return fallback; throw e; } };
async function save(p, data) { await fs.mkdir(path.dirname(p), {recursive:true,mode:0o700}); const tmp = `${p}.${crypto.randomUUID()}.tmp`; await fs.writeFile(tmp, JSON.stringify(data,null,2),{mode:0o600}); await fs.rename(tmp,p); }
export function describe(text) {
  const lines = text.split('\n');
  const description = skillDescription(text);
  // Extract source passages, not invented semantic classifications or success probabilities.
  const excerpts = regex => lines.flatMap((line,i) => regex.test(line) ? [{line:i+1,text:line.slice(0,800)}] : []).slice(0,20);
  return {description, situations:excerpts(/when|use for|use this|trigger|appropriate/i),
    inputs:excerpts(/input|require|prerequisite|dependenc/i), outputs:excerpts(/output|produce|deliver|generat/i),
    constraints:excerpts(/do not|don't|never|avoid|only|not use/i), headings:excerpts(/^#{1,4} /), method:'source_excerpts', extractor_version:2, semantic_review:null};
}

function indexExcerpts(profile) {
  const excerpts = [], indices = new Map();
  const indexed = {...profile, excerpts};
  for (const group of ['situations', 'inputs', 'outputs', 'constraints', 'headings']) {
    if (!Array.isArray(profile[group])) continue;
    indexed[group] = profile[group].map(({line, text}) => {
      const excerpt = [line, text];
      const key = JSON.stringify(excerpt);
      if (!indices.has(key)) {
        indices.set(key, excerpts.length);
        excerpts.push(excerpt);
      }
      return indices.get(key);
    });
  }
  return indexed;
}

export class Catalog {
  constructor(options={}) { this.client=options.client || new OSS(options); this.root=path.join(this.client.dir,'task-catalog'); }
  async state() { return load(path.join(this.root,'index.json'),{schema:1,repositories:{},cards:{},trends:{}}); }
  async publish(state) {
    await save(path.join(this.root,'index.json'),state);
    const cards=Object.fromEntries(Object.entries(state.cards).map(([id,c])=>{const {instructions,overview,fingerprint,...compact}=c;return [id,compact];}));
    await save(path.join(this.root,'routing.json'),{schema:1,updated_at:state.updated_at,cards,trends:state.trends});
  }
  async sync(config) {
    if (![600,1800,3600].includes(config.interval_seconds)) throw Error('interval_seconds must be 600, 1800 or 3600');
    await fs.mkdir(this.root,{recursive:true});
    const lock=path.join(this.root,'sync.lock');
    const fd=await fs.open(lock,'wx').catch(e=>{if(e.code==='EEXIST') throw Error('Another sync owns sync.lock; remove only after confirming its process ended');throw e;});
    await fd.writeFile(String(process.pid));
    const start=Date.now(), changed=[], errors=[], deferred=[];
    const deadline=start+(config.max_seconds_per_sync || 3600)*1000;
    let processed=0, unchangedRepositories=0, repositoriesSynced=0;
    try {
      const state=await this.state();
      const excluded = new Set((config.exclude_repositories || []).map(repo => parseSource(repo).repo.toLowerCase()));
      const allowed = repo => !excluded.has(repo.toLowerCase());
      for (const [id, card] of Object.entries(state.cards)) if (!allowed(card.repo)) delete state.cards[id];
      for (const repo of Object.keys(state.repositories)) if (!allowed(repo)) delete state.repositories[repo];
      for (const scope of config.trending || []) {
        try { const t=await this.client.trending(scope); const key=t.source; state.trends[key]={checked_at:t.data_checked_at,repositories:t.repositories}; }
        catch(e) {errors.push({phase:'trending',message:e.message});}
      }
      for (const trend of Object.values(state.trends)) trend.repositories = trend.repositories.filter(row => allowed(row.repo));
      const seeds=(config.repositories || []).map(r=>parseSource(r).repo).filter(allowed);
      const observed=config.include_observed === false ? [] : Object.values(state.trends).flatMap(t=>t.repositories.map(r=>r.repo));
      const repos=[...new Set([...seeds,...observed])];
      // Least recently inspected first prevents starvation when the budget is small.
      repos.sort((a,b)=>(state.repositories[a]?.last_attempt_at || state.repositories[a]?.checked_at || '').localeCompare(state.repositories[b]?.last_attempt_at || state.repositories[b]?.checked_at || ''));
      for (const repo of repos.slice(0,config.max_repositories_per_sync || 12)) {
        if(Date.now()>=deadline) {deferred.push({repo,reason:'time_budget'});break;}
        try {
          const meta=await this.client.resolve(repo);
          if(meta.archived) {for(const [id,c] of Object.entries(state.cards)) if(c.repo===repo) delete state.cards[id];state.repositories[repo]={...meta,checked_at:new Date().toISOString()};repositoriesSynced++;continue;}
          const previous=state.repositories[repo];
          if(previous?.inventory_complete && previous.commit===meta.commit) {
            for(const c of Object.values(state.cards)) if(c.repo===repo) {
              c.stars=meta.stars;c.license=meta.license;c.checked_at=new Date().toISOString();
              if(c.profile?.extractor_version!==2&&typeof c.instructions==='string'){const review=c.profile?.semantic_review;c.profile=describe(c.instructions);if(review?.blob_sha===c.blob_sha)c.profile.semantic_review=review;}
            }
            state.repositories[repo]={...previous,...meta,checked_at:new Date().toISOString(),last_attempt_at:new Date().toISOString()};
            unchangedRepositories++;
            repositoriesSynced++;
            await this.publish(state);
            continue;
          }
          const tree=await this.client.tree(repo,meta.commit);
          const entries=tree.filter(f=>f.type==='blob' && ['100644','100755'].includes(f.mode) && /(^|\/)SKILL\.md$/.test(f.path));
          const keep=new Set(entries.map(e=>`${repo}:${e.path}`));
          for(const [id,c] of Object.entries(state.cards)) if(c.repo===repo && !keep.has(id)) delete state.cards[id];
          const readme=tree.find(f=>/^readme\.md$/i.test(f.path));
          const overview=readme ? (await this.client.blob(repo,meta.commit,readme)).toString('utf8') : '';
          entries.sort((a,b)=>(state.cards[`${repo}:${a.path}`]?.checked_at||'').localeCompare(state.cards[`${repo}:${b.path}`]?.checked_at||''));
          for (const entry of entries.slice(0,config.max_skills_per_repository || 500)) {
            if(Date.now()>=deadline) {deferred.push({repo,reason:'time_budget'});break;}
            const id=`${repo}:${entry.path}`, old=state.cards[id];
            const parent=path.posix.dirname(entry.path);
            const files=tree.filter(f=>f.type!=='tree' && (parent==='.' || f.path.startsWith(parent+'/')));
            const fingerprint=digest(JSON.stringify(files.map(f=>[f.path,f.sha,f.mode])));
            const text=old?.blob_sha===entry.sha && typeof old.instructions==='string' ? old.instructions : (await this.client.blob(repo,meta.commit,entry)).toString('utf8');
            let card={...old,id,repo,commit:meta.commit,skill_path:entry.path,blob_sha:entry.sha,fingerprint,
              name:/^name:\s*["']?([\w.-]+)/m.exec(text)?.[1] || path.posix.basename(parent),
              license:meta.license,stars:meta.stars,instructions:text,overview:overview.slice(0,16000),
              profile:old?.blob_sha===entry.sha && old.profile?.extractor_version===2 ? old.profile : {...describe(text),...(old?.blob_sha===entry.sha&&old.profile?.semantic_review?.blob_sha===entry.sha?{semantic_review:old.profile.semantic_review}:{})},checked_at:new Date().toISOString(),
              source:`https://github.com/${repo}/blob/${meta.commit}/${entry.path}`};
            if (old?.fingerprint!==fingerprint) {card.ready=false;delete card.entrypoint; changed.push(id);}
            if(config.prewarm && !card.ready) {
              try { const prepared=await this.client.prepare(repo,{skillPath:entry.path,ref:meta.commit}); card.ready=true;card.entrypoint=prepared.entrypoint; }
              catch(e) { card.preparation_error=e.message; }
            }
            state.cards[id]=card;
            if(++processed % 25 === 0) await this.publish(state);
          }
          const complete=entries.every(entry=>{
            const c=state.cards[`${repo}:${entry.path}`];
            return c?.commit===meta.commit && c.blob_sha===entry.sha && typeof c.instructions==='string' && c.fingerprint;
          });
          if(!complete) deferred.push({repo,reason:'skill_batch_limit'});
          state.repositories[repo]={...meta,checked_at:new Date().toISOString(),skills:entries.length,inventory_complete:complete};
          repositoriesSynced++;
        } catch(e) { errors.push({repo,message:e.message}); }
        state.repositories[repo]={...state.repositories[repo],last_attempt_at:new Date().toISOString()};
        await this.publish(state);
      }
      state.updated_at=new Date().toISOString(); await this.publish(state);
      const result={updated_at:state.updated_at,cards:Object.keys(state.cards).length,ready:Object.values(state.cards).filter(c=>c.ready).length,changed,errors,deferred,processed,unchanged_repositories:unchangedRepositories,repositories_synced:repositoriesSynced,warnings:this.client.warnings,metrics:this.client.stats,elapsed_ms:Date.now()-start};
      await save(path.join(this.root,'last-sync.json'),result); return result;
    } finally {await fd.close();await fs.rm(lock,{force:true});}
  }
  async label(file) {
    const labels=await load(file,null), state=await this.state();
    if(!Array.isArray(labels)) throw Error('Expected an array of reviewed skill profiles');
    for(const label of labels) {
      const c=state.cards[label.id]; if(!c || c.blob_sha!==label.blob_sha) throw Error('Profile is not pinned to current skill evidence');
      for(const k of ['situations','inputs','outputs','constraints']) if(!Array.isArray(label[k]) || label[k].some(x=>typeof x!=='string')) throw Error(`Expected ${k} string array`);
      if(!Array.isArray(label.evidence) || !label.evidence.length || label.evidence.some(q=>typeof q!=='string'||!c.instructions.includes(q))) throw Error('Evidence quotes must occur verbatim in SKILL.md');
    }
    // Same lock as sync: no lost update between collector and semantic review.
    const lock=path.join(this.root,'sync.lock');const fd=await fs.open(lock,'wx');
    try {const latest=await this.state();for(const label of labels) {if(latest.cards[label.id]?.blob_sha!==label.blob_sha) throw Error('Skill changed during labeling'); latest.cards[label.id].profile.semantic_review=label;} await this.publish(latest);}
    finally {await fd.close();await fs.rm(lock,{force:true});} return {reviewed:labels.length};
  }
  async route(task, remoteSnapshot=null, origin=null, details=false) {
    const start=performance.now(), state=remoteSnapshot || await load(path.join(this.root,'routing.json'),null) || await this.state();
    if(!Array.isArray(task?.operations)||!task.operations.length||task.operations.length>12) throw Error('Provide 1–12 operations with public keywords');
    const unique=new Map();for(const c of Object.values(state.cards)) {const key=c.repo+':'+c.name;if(!unique.has(key)||(!unique.get(key).ready&&c.ready)) unique.set(key,c);}
    const cards=[...unique.values()];
    const docs=cards.map(c=>{const p=c.profile.semantic_review;return {c,terms:c.search_terms || words([c.name,c.profile.description,...(p?.situations||[]),...(p?.outputs||[]),...c.profile.situations.map(x=>x.text),...c.profile.outputs.map(x=>x.text),...c.profile.headings.map(x=>x.text)].join(' '))};});
    const df=new Map();for(const d of docs) for(const term of new Set(d.terms)) df.set(term,(df.get(term)||0)+1);
    const rankingNow=Date.now();
    const evidence = new Map();
    const shortlist = new Map();
    const operations=task.operations.map(op=>{
      if(typeof op.intent!=='string'||!Array.isArray(op.keywords)||!op.keywords.length) throw Error('Each operation needs intent and keywords');
      const need=guidanceNeed(op);
      const query=[...new Set(words(op.keywords.join(' ')))];
      for(const key of ['required_keywords','exclude_repos']) if(op[key]!==undefined && (!Array.isArray(op[key]) || op[key].some(x=>typeof x!=='string'||!x.trim()))) throw Error(`${key} must be an array of nonempty strings`);
      const required=[...new Set(words((op.required_keywords||[]).join(' ')))];
      const excluded=new Set((op.exclude_repos||[]).map(x=>x.toLowerCase()));
      const coverage=op.min_coverage??0;
      if(typeof coverage!=='number'||!Number.isFinite(coverage)||coverage<0||coverage>1) throw Error('min_coverage must be between 0 and 1');
      const maxPerRepo=op.max_per_repo??3;
      if(!Number.isInteger(maxPerRepo)||maxPerRepo<1||maxPerRepo>3) throw Error('max_per_repo must be 1, 2 or 3');
      const missingRequired=required.filter(w=>!docs.some(d=>d.terms.includes(w)));
      const signals=need?.required_signals;
      let broaderMatches=0;
      const ranked=docs.flatMap(({c,terms})=>{
        if(c.license===null || c.license==='NOASSERTION' || excluded.has(c.repo.toLowerCase()) || required.some(w=>!terms.includes(w))) return [];
        const matches=query.filter(w=>terms.includes(w));if(matches.length < Math.min(2,query.length) || matches.length/query.length<coverage) return [];
        if(signals&&!matchesGuidance(new Set(words(`${c.name} ${c.profile.description}`)),signals)){
          broaderMatches++;
          return [];
        }
        const score=matches.reduce((s,w)=>s+Math.log(1+cards.length/(1+df.get(w))),0)/Math.sqrt(query.length);
        return [{card:c,matched_terms:matches,retrieval_score:score,popularity:popularity(c,state.trends,rankingNow)}];
      }).sort((a,b)=>b.retrieval_score-a.retrieval_score || b.popularity.score-a.popularity.score || a.card.id.localeCompare(b.card.id));
      const repoCounts=new Map();
      const selected=ranked.filter(x=>{const repo=x.card.repo.toLowerCase();const n=repoCounts.get(repo)||0;if(n>=maxPerRepo)return false;repoCounts.set(repo,n+1);return true;}).slice(0,3);
      const candidates = selected.map(({card:c, ...match}) => {
        if (!evidence.has(c.id)) {
          const trending = Object.entries(state.trends).flatMap(([source,t]) =>
            t.repositories.filter(r=>r.repo===c.repo).map(r=>({...r,source,checked_at:t.checked_at})));
          evidence.set(c.id, {
            id:c.id, name:c.name, repo:c.repo, commit:c.commit, path:c.skill_path, blob_sha:c.blob_sha,
            license:c.license, ready:c.ready, entrypoint:c.entrypoint, profile:c.profile, source:c.source,
            stars:c.stars, trending, checked_at:c.checked_at, ...(c.detail_hash?{detail_hash:c.detail_hash,detail_origin:origin}:{})
          });
          const description = String(c.profile.description || '').replace(/\s+/g,' ').trim();
          const characters = [...description];
          const summary = {id:c.id, kind:'skill_guidance', name:c.name, commit:c.commit, license:c.license, ready:c.ready};
          if (description) summary.description = characters.slice(0,240).join('');
          if (characters.length > 240 || c.description_truncated) summary.description_truncated = true;
          if (c.profile.semantic_review && c.profile.semantic_review.blob_sha === c.blob_sha) summary.reviewed = true;
          if (trending.length) {
            const latest = trending.reduce((a,b)=>(b.checked_at || '') > (a.checked_at || '') ? b : a);
            const {since,rank,language_filter} = latest;
            summary.trending = {since,rank,...(language_filter && {language_filter})};
          }
          shortlist.set(c.id, summary);
        }
        return {...shortlist.get(c.id), ...match};
      });
      const diagnostic=candidates.length?undefined:{
        reason:!cards.length?'empty_catalog':missingRequired.length?'required_terms_absent':broaderMatches?'specialist_guidance_missing':'no_eligible_match',
        missing_required_terms:missingRequired,catalog_cards:cards.length,
        ...(broaderMatches?{broader_matches:broaderMatches}:{}),
        next_action:'Use explicit public discovery_queries with --discover to cover this operation.'
      };
      return {intent:op.intent,keywords:op.keywords,...(need?{guidance_need:need}:{}),...(op.implementation_required!==undefined?{implementation_required:op.implementation_required}:{}),constraints:op.constraints || [],candidates,...(diagnostic?{diagnostic}:{}),...((required.length||excluded.size||coverage||maxPerRepo!==3)?{filters:{required_keywords:required,exclude_repos:[...excluded],min_coverage:coverage,max_per_repo:maxPerRepo},eligible_candidates:ranked.length}:{})};
    });
    const status = !cards.length ? 'empty_catalog' : evidence.size ? 'candidates_only' : 'no_matches';
    const result={schema:1,selection_schema:2,selection_contract:'Skills supply guidance, not necessarily runtime code. Reject by fit, not missing implementation. Open selected source; map instructions to artifact changes and checks.',trace_id:crypto.randomUUID(),created_at:new Date().toISOString(),catalog_updated_at:state.updated_at || null,status,catalog_origin:origin,operations,
      requests:this.client.stats.requests,warnings:this.client.warnings,elapsed_ms:performance.now()-start};
    await save(path.join(this.root,'traces',result.trace_id+'.json'), {...result,evidence:Object.fromEntries(evidence)});
    if (!details) return result;
    return {...result, operations:operations.map(op=>({...op,candidates:op.candidates.map(({id,matched_terms,retrieval_score,popularity}) =>
      ({...evidence.get(id),matched_terms,retrieval_score,popularity}))})),
      selection_required:'Host must check fit, constraints and expected output, then read full pinned instructions. Scores are retrieval, not success probabilities.'};
  }
  async discoverMissing(result, task, options={}) {
    const started=performance.now();
    // Only caller-authored public queries leave the machine; never derive one from private intent.
    const rejected=new Set((result.host_reported_outcome?.decisions||[]).filter(d=>d.status==='rejected').map(d=>d.id));
    const pending=result.operations.map((op,i)=>{
      const reason=task.operations[i].discovery_reason;
      if(reason!==undefined&&(typeof reason!=='string'||!reason.trim()||reason.length>1000))throw Error('discovery_reason must be a concise nonempty caller explanation');
      const allRejected=op.candidates.length>0&&op.candidates.every(c=>rejected.has(c.id));
      const miss=op.diagnostic?.reason==='specialist_guidance_missing'?'specialist_guidance_missing':'catalog_miss';
      return {op,queries:task.operations[i].discovery_queries,reason:reason||(!op.candidates.length?miss:allRejected?'all_catalog_candidates_rejected':op.implementation_required?'implementation_required':null)};
    }).filter(x=>x.reason);
    if(options.resume&&!pending.length)throw Error('Review and reject unsuitable candidates, or provide discovery_reason for additional implementation discovery');
    for(const {queries} of pending) if(queries!==undefined&&(!Array.isArray(queries)||queries.length>2||queries.some(q=>typeof q!=='string'||!q.trim()||q.length>200)))throw Error('discovery_queries needs at most two public strings of 1–200 characters');
    const unique=[...new Set(pending.flatMap(x=>x.queries||[]))];
    if(unique.length>4)throw Error('At most four distinct fallback queries per task; split a larger request');
    const outcomes=new Map(await Promise.all(unique.map(async query=>{
      try{return [query,{query,...await this.client.discover(query,{since:options.since||'weekly',limit:3})}];}
      catch(error){return [query,{query,error:error.code||'discovery_failed'}];}
    })));
    for(const {op,queries,reason} of pending){
      const searches=(queries||[]).map(q=>outcomes.get(q));
      const candidates=[...new Map(searches.flatMap(s=>s.candidates||[]).filter(c=>!(op.filters?.exclude_repos||[]).includes(c.repo.toLowerCase())).map(c=>[c.repo,{id:c.repo,...c,...(!c.license||c.license==='NOASSERTION'?{license_review_required:true}:{})}])).values()].slice(0,3);
      op.discovery={reason,status:!queries?.length?'needs_public_queries':candidates.length?'inspection_required':'no_candidates',candidates,searches:searches.map(({candidates,...rest})=>rest),catalog_filters_relaxed:false,notice:'Inspect pinned source and license before applying. For a discovered skill, use catalog-open with the repository, --ref and --file.'};
    }
    result.coverage={catalog_matched:result.operations.filter(o=>o.candidates.some(c=>!rejected.has(c.id))).length,discovery_leads:result.operations.filter(o=>o.discovery?.candidates.length).length,unresolved:result.operations.filter(o=>!o.candidates.some(c=>!rejected.has(c.id))&&!o.discovery?.candidates.length).length};
    if(!result.coverage.catalog_matched&&result.coverage.discovery_leads)result.status='discovery_candidates_only';
    result.discovery_metrics={...this.client.stats};result.requests=(options.resume?result.requests:0)+this.client.stats.requests;
    result.discovery_attempts=[...(result.discovery_attempts||[]),{at:new Date().toISOString(),queries:unique,metrics:{...this.client.stats}}].slice(-16);
    result.elapsed_ms+=performance.now()-started;result.warnings=this.client.warnings;
    const file=path.join(this.root,'traces',result.trace_id+'.json');
    const trace=await load(file,null);
    const discoveryEvidence={...trace?.discovery_evidence};
    for(const {op} of pending)for(const candidate of op.discovery.candidates)discoveryEvidence[candidate.id]=candidate;
    await save(file,{...trace,...result,discovery_evidence:discoveryEvidence});
    const {host_reported_outcome,...packet}=result;return packet;
  }
  async resumeDiscovery(id, task, options={}) {
    if(!traceID.test(id||''))throw Error('Provide --trace TRACE_ID');
    const saved=await load(path.join(this.root,'traces',id+'.json'),null);
    if(!saved)throw Error('Catalog trace not found');
    if(saved.status==='direct_work')throw Error('Direct work has no discovery scope; route a new task');
    const scope=op=>({intent:op.intent,keywords:op.keywords,guidance_need:guidanceNeed(op),implementation_required:op.implementation_required,constraints:op.constraints||[],required_keywords:words((op.required_keywords||op.filters?.required_keywords||[]).join(' ')),exclude_repos:(op.exclude_repos||op.filters?.exclude_repos||[]).map(r=>r.toLowerCase()),min_coverage:op.min_coverage??op.filters?.min_coverage??0,max_per_repo:op.max_per_repo??op.filters?.max_per_repo??3});
    if(!Array.isArray(task?.operations)||task.operations.length!==saved.operations.length||task.operations.some((op,i)=>!saved.operations[i].keywords||JSON.stringify(scope(op))!==JSON.stringify(scope(saved.operations[i]))))throw Error('Resume must preserve original intent, keywords, constraints and filters; only discovery queries/reasons may change');
    const {evidence,discovery_evidence,instruction_reads,contributions,...result}=saved;
    return this.discoverMissing(result,task,{...options,resume:true});
  }
  async open(id, candidateID, {ref, file:skillPath}={}) {
    if(!traceID.test(id||'')||!candidateID)throw Error('Provide --trace TRACE_ID and a skill candidate ID');
    const file=path.join(this.root,'traces',id+'.json'),trace=await load(file,null);
    if(!trace)throw Error('Catalog trace not found');
    if(ref!==undefined||skillPath!==undefined) {
      const repo=candidateID;
      const lead=Object.hasOwn(trace.discovery_evidence||{},repo)&&trace.discovery_evidence[repo];
      if(!lead)throw Error('Repository was not discovered on this trace');
      if(!/^[a-f0-9]{40}$/.test(ref||'')||typeof skillPath!=='string'||!/(^|\/)SKILL\.md$/.test(skillPath)){
        throw Error('Opening a discovered skill requires --ref FULL_SHA and --file PATH/SKILL.md');
      }
      skillPath=safePath(skillPath);
      candidateID=`${repo}:${skillPath}`;
      const registered=trace.evidence?.[candidateID];
      if(registered&&registered.commit!==ref)throw Error('Skill already has a different source pin on this trace');
      if(!registered) {
        const source=await this.client.readSource(repo,skillPath,ref,true);
        if(source.commit!==ref||source.repo!==repo||source.path!==skillPath||!/^[a-f0-9]{40}$/.test(source.blob_sha||'')||source.truncated){
          throw Error('Discovered skill source pin mismatch or incomplete instructions');
        }
        const frontmatter=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source.text)?.[1];
        const name=/^name:[ \t]*["']?([a-z0-9-]+)["']?[ \t]*$/mi.exec(frontmatter||'')?.[1];
        const description=skillDescription(source.text);
        if(!name||!description)throw Error('Discovered SKILL.md needs name and description frontmatter');
        const c={id:candidateID,name,repo,path:skillPath,commit:ref,blob_sha:source.blob_sha,
          license:lead.license,source:`https://github.com/${repo}/blob/${ref}/${skillPath}`,
          profile:{description},discovery_repo:repo,trending:lead.trending?[lead.trending]:[]};
        trace.evidence={...trace.evidence,[candidateID]:c};
        return this.saveInstructionRead(file,trace,c,source);
      }
    }
    const c=Object.hasOwn(trace.evidence||{},candidateID)&&trace.evidence[candidateID];
    if(!c)throw Error('Skill candidate not found in this trace');
    const cached=trace.instruction_reads?.[candidateID];
    if(cached&&cached.commit===c.commit&&cached.blob_sha===c.blob_sha&&digest(cached.text)===cached.sha256)return {trace_id:id,id:candidateID,source:c.source,commit:c.commit,blob_sha:c.blob_sha,text:cached.text,cached:true};
    const source=await this.client.readSource(c.repo,c.path,c.commit,true);
    if(source.blob_sha!==c.blob_sha||source.commit!==c.commit||source.truncated)throw Error('Skill source pin mismatch or incomplete instructions');
    return this.saveInstructionRead(file,trace,c,source);
  }
  async saveInstructionRead(file,trace,c,source) {
    const read={commit:source.commit,blob_sha:source.blob_sha,text:source.text,sha256:digest(source.text),opened_at:new Date().toISOString()};
    trace.instruction_reads={...trace.instruction_reads,[c.id]:read};
    await save(file,trace);
    return {trace_id:trace.trace_id,id:c.id,source:c.source,commit:c.commit,blob_sha:c.blob_sha,text:source.text,cached:false};
  }
  async detail(trace, ...ids) {
    if (!traceID.test(trace || '') || !ids.length || ids.some(id => !id)) {
      throw Error('Provide --trace TRACE_ID and one or more candidate IDs');
    }
    const saved = await load(path.join(this.root,'traces',trace+'.json'),null);
    if (!saved) throw Error('Catalog trace not found in this cache');
    // Older traces stored evidence inline and lacked a license and blob hash.
    const evidence = saved.evidence ?? Object.fromEntries(
      saved.operations.flatMap(op => op.candidates).filter(c => c.profile).reverse().map(c => [c.id, c])
    );
    const candidates = await Promise.all([...new Set(ids)].map(async id => {
      if (!Object.hasOwn(evidence,id)) throw Error(`Candidate not found in this catalog trace: ${id}`);
      const item=evidence[id];
      if(!item.detail_hash)return item;
      if(!/^[a-f0-9]{64}$/.test(item.detail_hash))throw Error('Invalid detail hash');
      const url=new URL(`details/${item.detail_hash}.json`,catalogURL(item.detail_origin)).href;
      const client=new OSS({...this.client,cache:this.client.dir,fetch:(url,init)=>{const headers={...init.headers};delete headers.Authorization;return this.client.fetch(url,{...init,headers});}});
      let raw;
      try{raw=await client.cached(url,{json:false,immutable:true,max:2*1024*1024});}finally{for(const k of Object.keys(client.stats))this.client.stats[k]+=client.stats[k];for(const warning of client.warnings)this.client.warn(warning);}
      if(hash(raw)!==item.detail_hash)throw Error('Detail checksum mismatch; reroute to refresh evidence');
      const full=publicSnapshot(JSON.parse(raw)).cards[id];
      if(!full || full.commit!==item.commit || full.blob_sha!==item.blob_sha)throw Error('Detail source pin mismatch');
      const {detail_hash,detail_origin,...rest}=item;
      return {...rest,profile:full.profile};
    }));
    if (ids.length === 1) return {trace_id:trace, candidate:candidates[0]};
    return {
      trace_id:trace, profile_format:'indexed_excerpts',
      candidates:candidates.map(c => ({...c, profile:indexExcerpts(c.profile)}))
    };
  }
  async record(file) {
    const event=await load(file,null);
    if(!traceID.test(event?.trace_id||'')) throw Error('Invalid trace_id');
    const p=path.join(this.root,'traces',event.trace_id+'.json'),trace=await load(p,null);
    const ids=new Set([...(trace?.operations.flatMap(o=>[...o.candidates,...(o.discovery?.candidates||[])].map(c=>c.id)) || []),...Object.keys(trace?.discovery_evidence||{})]);
    for(const [id,skill] of Object.entries(trace?.evidence||{}))if(skill.discovery_repo)ids.add(id);
    const discoveryCards=new Map([...(trace?.operations.flatMap(o=>o.discovery?.candidates||[])||[]),...Object.values(trace?.discovery_evidence||{})].map(c=>[c.id,c]));
    const discovered=new Set([...(trace?.operations.flatMap(o=>(o.discovery?.candidates||[]).map(c=>c.id))||[]),...Object.keys(trace?.discovery_evidence||{})]);
    if(!Array.isArray(event.decisions)||!event.decisions.length) throw Error('Decisions required');
    for(const d of event.decisions) if(!ids.has(d.id)||!['used','rejected'].includes(d.status)||typeof d.reason!=='string'||(d.status==='used'&&(!d.artifacts?.length||!d.checks?.length))) throw Error('Each decision needs candidate id, status, reason; used needs artifacts and checks');
    for(const d of event.decisions)if(d.status==='used'&&discovered.has(d.id)&&(!/^[a-f0-9]{40}$/.test(d.source?.commit||'')||d.source?.repo!==d.id))throw Error('Used discovery candidates require inspected source.repo and full source.commit pin');
    for(const d of event.decisions) {
      if(d.status!=='used')continue;
      const skill=trace.evidence?.[d.id];
      const repo=skill?.discovery_repo||d.id;
      const commit=skill?.commit||d.source?.commit;
      const review=d.license_review;
      if(discoveryCards.get(repo)?.license_review_required&&(!review||typeof review.license!=='string'||!review.license.trim()||['NOASSERTION','UNKNOWN'].includes(review.license)||typeof review.evidence!=='string'||!review.evidence.startsWith(`https://github.com/${repo}/blob/${commit}/`))){
        throw Error('Unclassified GitHub license requires a caller license_review with license and pinned source evidence URL');
      }
      if(!skill&&discovered.has(d.id)&&d.applications!==undefined)throw Error('Use catalog-open to register the discovered SKILL.md and record applications under its returned skill ID');
    }
    for(const d of event.decisions)if(Object.hasOwn(trace.evidence||{},d.id)&&(trace.selection_schema>=2||trace.evidence[d.id].discovery_repo)){const read=trace.instruction_reads?.[d.id];if(read&&digest(read.text)!==read.sha256)throw Error('Stored skill instruction checksum mismatch');verifySkillDecision(d,trace.evidence[d.id],read);}
    const decisions=new Map((trace.host_reported_outcome?.decisions||[]).map(d=>[d.id,d]));
    for(const d of event.decisions)decisions.set(d.id,d);
    trace.host_reported_outcome={...event,recorded_at:new Date().toISOString(),decisions:[...decisions.values()]};trace.contributions=contributionSummary(trace);await save(p,trace);return {trace_id:event.trace_id,recorded:true,contributions:contributionSummary(trace,{compact:true}),trust:'Host-reported outcome; not independently executed by this command'};
  }
}
export async function catalogCommand(command,args,opts) {
  const c=new Catalog(opts);
  if(command==='catalog-sync'||command==='catalog-watch') {
    const config=await load(opts.config,null);if(!config) throw Error('--config required');
    if(![600,1800,3600].includes(config.interval_seconds)) throw Error('Invalid interval_seconds');
    if(command==='catalog-sync') return c.sync(config);
    // Product worker, explicitly launched by the operator. Never runs in request path.
    do {try{console.log(JSON.stringify(await c.sync(config)));}catch(e){console.error(e.message);} await new Promise(r=>setTimeout(r,config.interval_seconds*1000));}while(true);
  }
  if(command==='catalog-connect') {
    const url=catalogURL(opts['catalog-url']);
    await save(path.join(c.root,'connection.json'),{url});
    return {catalog_url:url,configured:true,note:'Configuration saved locally. Reachability is checked on the first lookup.'};
  }
  if(command==='catalog-open')return c.open(opts.trace,args[0],opts);
  if(command==='catalog-detail') return c.detail(opts.trace,...args);
  if(command==='catalog-discover')return c.resumeDiscovery(opts.trace,await load(opts.file,null),opts);
  if(command==='catalog-route') {
    const task=await load(opts.file,null),decision=directDecision(task);
    if(decision){
      if(!Array.isArray(task.operations)||!task.operations.length||task.operations.length>12||task.operations.some(op=>typeof op.intent!=='string'||!op.intent.trim()))throw Error('Direct work requires 1–12 task operations with intent');
      const result={schema:1,trace_id:crypto.randomUUID(),created_at:new Date().toISOString(),status:'direct_work',catalog_origin:null,decision,operations:task.operations.map(op=>({intent:op.intent,constraints:op.constraints||[],candidates:[]})),requests:0,warnings:[]};
      await save(path.join(c.root,'traces',result.trace_id+'.json'),{...result,evidence:{}});return result;
    }
    const configured=opts['catalog-url']||process.env.HOT_PICK_CATALOG_URL||(await load(path.join(c.root,'connection.json'),{})).url;
    // Verified public deployment is the zero-configuration bootstrap for a new reader.
    // An existing operator/local inventory remains local unless explicitly connected.
    const local=configured?null:await load(path.join(c.root,'routing.json'),null)||await c.state();
    const remote=configured||(Object.keys(local.cards).length?null:'https://jinsim.github.io/hot-pick/index.json');
    if(!remote){const result=await c.route(task,null,null,opts.details);return opts.discover?c.discoverMissing(result,task,opts):result;}
    const url=catalogURL(remote);
    // Dedicated client never forwards GitHub credentials to a catalog endpoint.
    const client=new OSS({...opts,github:'https://catalog.invalid'});
    const originalFetch=client.fetch;
    client.fetch=(url,init)=>{const headers={...init.headers};delete headers.Authorization;return originalFetch(url,{...init,headers});};
    let snapshot;
    try{const raw=await client.cached(url,{stale:true,max:32*1024*1024});snapshot=raw.format==='hot-pick-index-v1'?validateIndex(raw):publicSnapshot(raw);}
    catch(error){
      if(!opts.discover)throw error;
      client.warn('catalog_unavailable:'+(error.code||'invalid_or_unavailable'));
      c.client.stats=client.stats;c.client.warnings=client.warnings;
      const result=await c.route(task,{cards:{},trends:{}},url);
      result.status='catalog_unavailable';
      for(const op of result.operations)op.diagnostic.reason='catalog_unavailable';
      return c.discoverMissing(result,task,opts);
    }
    c.client.stats=client.stats;c.client.warnings=client.warnings;
    const result=await c.route(task,snapshot,url,false);
    if(opts.details){for(const op of result.operations)op.candidates=await Promise.all(op.candidates.map(async candidate=>({...candidate,...(await c.detail(result.trace_id,candidate.id)).candidate})));result.requests=c.client.stats.requests;result.warnings=c.client.warnings;}
    return opts.discover?c.discoverMissing(result,task,opts):result;
  }
  if(command==='catalog-review-queue') {
    const state=await c.state();return {items:Object.values(state.cards).filter(x=>x.profile.semantic_review?.blob_sha!==x.blob_sha).slice(0,opts.limit||20).map(x=>({id:x.id,blob_sha:x.blob_sha,commit:x.commit,source:x.source,instructions:x.instructions,overview:x.overview})),note:'One-shot local host review only; no LLM daemon or API call. Apply validated profiles with catalog-label.'};
  }
  if(command==='catalog-label') return c.label(opts.file);
  if(command==='catalog-record') return c.record(opts.file);
  const s=await c.state();return {cards:Object.keys(s.cards).length,ready:Object.values(s.cards).filter(x=>x.ready).length,updated_at:s.updated_at,last_sync:await load(path.join(c.root,'last-sync.json'),null)};
}
