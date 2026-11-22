"""Run independent paired Codex sessions using the caller's existing allowance."""
import argparse, datetime, hashlib, json, os, pathlib, shutil, signal, subprocess, time, tomllib
ROOT = pathlib.Path(__file__).resolve().parents[2]
DATA = ROOT / '.research/paired-domains-2026-11-29'
TASKS = {
 'calendar': '''Build a weekly recurrence tool. For America/New_York starting at local 2026-03-01 09:00, enumerate four Sundays, preserve local 09:00 across DST, and optionally exclude local March 15 without replenishing the original count. Return before/after JSON. Use an appropriate open-source implementation and verify it.
Interface for testing: runner.json contains {"argv":["python3","solution.py"]} or a Node equivalent. The command reads one JSON object from stdin and prints one JSON object, with no extra stdout. Input: {"start_local":"2026-03-01T09:00:00","timezone":"America/New_York","count":4,"exclude_dates":["2026-03-15"]}. Support other valid naive ISO local starts, IANA zones and integer counts 1..52, weekly intervals from that start. Output {"before":[{"local":"ISO with UTC offset","utc":"UTC ISO"}],"after":[same shape after exclusions]}. Exclusions are local ISO dates, applied after COUNT. Reject invalid/missing zone, invalid start/date, noninteger/out-of-range count or nonarray exclusions with nonzero CLI exit. Inputs are bounded small data, no service/deployment required.''',
 'geo': '''Build a GeoJSON point-containment tool. Holes are excluded; exterior and hole boundaries can independently be included/excluded. Support Polygon, MultiPolygon and Feature wrappers. Compare actual output to explicit expected points inside/outside/holes/boundaries. Use an appropriate GitHub open-source implementation and verify it.
Interface for testing: runner.json contains {"argv":["node","solution.mjs"]} or a Python equivalent. Read one stdin JSON object {"point":[x,y],"geometry":GEOJSON,"outerBoundary":"include","holeBoundary":"exclude"}; print {"inside":true or false}, no extra stdout. Default both boundary options to include. Coordinates are finite planar [x,y] pairs; topology is valid closed simple rings with valid holes. Do not add geodesic, antimeridian or self-intersection inference. Reject invalid point, unsupported/empty geometry, unclosed/too-short rings, invalid boundary values with nonzero exit.''',
 'sanitize': '''Build a sanitizer for pasted HTML: preserve paragraphs, bold, italic and absolute HTTPS links while removing scripts, event handlers, javascript URLs and SVG execution paths. Use an appropriate GitHub open-source implementation rather than regex sanitization; verify attack and normal documents and output JSON.
Interface for testing: runner.json contains {"argv":["node","solution.cjs"]} or a Python equivalent. Read {"html":"untrusted HTML"} from stdin; print {"html":"sanitized HTML"}, no other stdout. Allow only p,b,strong,i,em,a tags, and href on a. Keep href only for absolute HTTPS URLs without embedded whitespace/control characters. Drop content inside script/style/svg/math/template; strip other unallowed wrappers while retaining harmless text. No data/aria/style/id/event attributes. Reject nonstring HTML with nonzero CLI exit. Preserve UTF-8 text, formatting structure and safe links. Output need not serialize identically if DOM-equivalent.'''
}
COMMON = '''Work only inside this assigned directory. Do not inspect sibling runs, historical experiments, repository history, hidden graders, other sessions or private files. No subagents, commits, pushes, messages, deployments or model API calls. No paid services. Solve the request completely and run meaningful local checks. Ordinary public web/GitHub searches and free dependencies are allowed. Use an existing suitable dependency when useful; no repository is prescribed. Keep third-party installation/runtime inside this directory, disable lifecycle scripts where feasible, inspect actual capabilities and licenses. Create provenance.json naming the actual open source used, repository URL, package/source version and application reason; do not claim a recommendation was an application. Supply runner.json and concise final results. No interactive input is available. '''
BASE = 'Do not invoke hot-pick, inspect its files or use any other preinstalled skill. Solve normally using your knowledge and ordinary tools. '
TREAT = 'Use hot-pick for this task. Read the frozen copy at hot-pick/SKILL.md and follow it through actual task completion. Invoke its CLI with --cache .hot-pick-cache. Do not use other preinstalled skills. '
ORDER = [('calendar','baseline'),('calendar','hot-pick'),('geo','hot-pick'),('geo','baseline'),('sanitize','baseline'),('sanitize','hot-pick')]

def config():
 c=tomllib.loads((pathlib.Path.home()/'.codex/config.toml').read_text())
 return {k:c.get(k) for k in ['model','model_provider','model_reasoning_effort']}

def run_one(case,arm,frozen,manifest):
 d=DATA/(case+'-'+arm)
 if d.exists(): raise RuntimeError('Never overwrite an existing run: '+str(d))
 d.mkdir(parents=True);(d/'package.json').write_text('{"name":"isolated-agent-task","private":true,"type":"module"}\n')
 if arm!='baseline': shutil.copytree(frozen,d/'hot-pick')
 prompt=COMMON+(BASE if arm=='baseline' else TREAT)+TASKS[case]
 (d/'request.txt').write_text(prompt)
 env=os.environ.copy(); env['PATH']=manifest['node_bin']+os.pathsep+env['PATH']
 env['npm_config_cache']=str(d/'.npm-cache');env['PIP_CACHE_DIR']=str(d/'.pip-cache')
 if config()!=manifest['configuration']: raise RuntimeError('Model configuration changed between arms')
 argv=['codex','exec','--ephemeral','--skip-git-repo-check','--json','-s','danger-full-access','-C',str(d),'-c','project_doc_max_bytes=0',prompt]
 started=time.time();perf=time.monotonic();timed_out=False
 with (DATA/(d.name+'.jsonl')).open('w') as out,(DATA/(d.name+'.stderr')).open('w') as err:
  p=subprocess.Popen(argv,stdout=out,stderr=err,env=env,start_new_session=True)
  try: code=p.wait(timeout=480)
  except subprocess.TimeoutExpired:
   timed_out=True;os.killpg(p.pid,signal.SIGTERM)
   try: code=p.wait(timeout=10)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);code=p.wait()
 events=[]
 for line in (DATA/(d.name+'.jsonl')).read_text().splitlines():
  try: events.append(json.loads(line))
  except ValueError:pass
 usages=[e['usage'] for e in events if e.get('type')=='turn.completed'];keys=set().union(*(u.keys() for u in usages)) if usages else set()
 usage={k:sum(u.get(k,0) for u in usages) for k in keys} if usages else None
 row={'case':case,'arm':arm,'started_at':datetime.datetime.fromtimestamp(started,datetime.timezone.utc).isoformat(),'finished_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'wall_seconds':time.monotonic()-perf,'exit_code':code,'timed_out':timed_out,'usage':usage,'completed_turns':len(usages),'log_sha256':hashlib.sha256((DATA/(d.name+'.jsonl')).read_bytes()).hexdigest()}
 rows=json.loads((DATA/'summary.json').read_text()) if (DATA/'summary.json').exists() else [];rows.append(row);(DATA/'summary.json').write_text(json.dumps(rows,indent=2)+'\n');print(json.dumps(row),flush=True)
 return row

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--improved',nargs='*');args=parser.parse_args();DATA.mkdir(parents=True,exist_ok=True)
 if args.improved is not None:
  manifest=json.loads((DATA/'protocol.json').read_text());frozen=DATA/'frozen-improved';shutil.copytree(ROOT/'skills/hot-pick',frozen)
  (DATA/'improved-source-sha256.json').write_text(json.dumps({str(p.relative_to(frozen)):hashlib.sha256(p.read_bytes()).hexdigest() for p in frozen.rglob('*') if p.is_file()},indent=2))
  for case in args.improved or TASKS:run_one(case,'hot-pick-improved',frozen,manifest)
  return
 if (DATA/'protocol.json').exists():raise RuntimeError('Preserve original protocol and runs; choose another DATA for a new experiment')
 frozen=DATA/'frozen-original';shutil.copytree(ROOT/'skills/hot-pick',frozen)
 node_bin=str((ROOT/'.research/session-validation/fresh/sanitize/node-v24.15.0-darwin-arm64/bin').resolve())
 if not (pathlib.Path(node_bin)/'node').exists():node_bin=str(pathlib.Path(shutil.which('node')).parent)
 manifest={'created_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'configuration':config(),'node_bin':node_bin,'node_version':subprocess.check_output([str(pathlib.Path(node_bin)/'node'),'--version'],text=True).strip(),'python_version':subprocess.check_output(['python3','--version'],text=True).strip(),'codex_version':subprocess.check_output(['codex','--version'],text=True).strip(),'timeout_seconds':480,'common_prompt':COMMON,'baseline_prompt':BASE,'treatment_prompt':TREAT,'tasks':TASKS,'order':ORDER,'skill_files_sha256':{str(p.relative_to(frozen)):hashlib.sha256(p.read_bytes()).hexdigest() for p in frozen.rglob('*') if p.is_file()},'grader_sha256':{n:hashlib.sha256((ROOT/'benchmarks/paired-domains'/n).read_bytes()).hexdigest() for n in ['grade.py','html-grade.mjs']},'limitations':['One pair per task; descriptive, not statistically generalizable','Prompt caching and external network/CDN caches uncontrolled','Instruction/directory isolation, not OS sandboxing','Global tool/skill metadata may appear in both contexts; baseline forbids skill invocation','Prior historical sessions are not paired comparator data','Model usage is actual turn.completed counts, not dollar cost; cached input is a subset of input']}
 (DATA/'protocol.json').write_text(json.dumps(manifest,indent=2)+'\n')
 for case,arm in ORDER:run_one(case,arm,frozen,manifest)
if __name__=='__main__':main()
