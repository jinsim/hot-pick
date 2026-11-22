"""Predeclared independent functional acceptance, outside timed agent sessions."""
import datetime, hashlib, json, os, pathlib, subprocess, time
ROOT=pathlib.Path(__file__).resolve().parents[2];DATA=ROOT/'.research/paired-domains-2026-11-29'

def invoke(d,payload,env):
 try:
  argv=json.loads((d/'runner.json').read_text())['argv']
  if not isinstance(argv,list) or not argv or any(not isinstance(x,str) for x in argv):raise ValueError('Invalid runner argv')
  r=subprocess.run(argv,cwd=d,input=json.dumps(payload,ensure_ascii=False),capture_output=True,text=True,timeout=12,env=env)
  output=json.loads(r.stdout) if r.returncode==0 and len(r.stdout)<65536 else None
  return r.returncode,output
 except Exception as e:return None,{'grader_error':type(e).__name__}

def calendar(d,env):
 rows=[]
 base={'start_local':'2026-03-01T09:00:00','timezone':'America/New_York','count':4,'exclude_dates':['2026-03-15']}
 spring=[{'local':f'2026-03-{day}T09:00:00'+('-05:00' if day=='01' else '-04:00'),'utc':f'2026-03-{day}T'+('14' if day=='01' else '13')+':00:00Z'} for day in ['01','08','15','22']]
 autumn=[{'local':f'2026-{date}T09:00:00'+('-04:00' if date=='10-25' else '-05:00'),'utc':f'2026-{date}T'+('13' if date=='10-25' else '14')+':00:00Z'} for date in ['10-25','11-01','11-08','11-15']]
 def canonical(items):
  return [(datetime.datetime.fromisoformat(x['local']).isoformat(),datetime.datetime.fromisoformat(x['utc'].replace('Z','+00:00')).isoformat()) for x in items]
 for name,payload,expected in [('spring-exclusion',base,spring),('spring-no-exclusion',{**base,'exclude_dates':[]},spring),('duplicate-exclusion',{**base,'exclude_dates':['2026-03-15']*2},spring),('exclude-all',{**base,'exclude_dates':['2026-03-'+x for x in ['01','08','15','22']]},spring),('autumn-dst',{**base,'start_local':'2026-10-25T09:00:00','exclude_dates':['2026-11-01']},autumn)]:
  code,out=invoke(d,payload,env)
  try:passed=code==0 and canonical(out['before'])==canonical(expected) and canonical(out['after'])==canonical([x for x in expected if x['local'][:10] not in payload['exclude_dates']])
  except Exception:passed=False
  rows.append({'name':name,'passed':passed,'tier':'primary' if name=='spring-exclusion' else 'robustness'})
 invalid=[('missing-zone',{k:v for k,v in base.items() if k!='timezone'}),('bad-zone',{**base,'timezone':'Invalid/Nowhere'}),('bad-start',{**base,'start_local':'2026-99-01'}),('count-zero',{**base,'count':0}),('count-fraction',{**base,'count':2.5}),('bad-exclusion',{**base,'exclude_dates':['2026-03-99']}),('exclusion-not-array',{**base,'exclude_dates':'2026-03-15'})]
 for name,p in invalid:
  code,_=invoke(d,p,env);rows.append({'name':name,'passed':code is not None and code!=0,'tier':'robustness'})
 return rows

def geo(d,env):
 outer=[[-10,-10],[10,-10],[10,10],[-10,10],[-10,-10]];hole=[[-3,-3],[3,-3],[3,3],[-3,3],[-3,-3]];second=[[20,0],[24,0],[24,4],[20,4],[20,0]]
 points=[('outside',[-12,0],'false'),('inside',[6,0],'true'),('hole',[0,0],'false'),('outer-edge',[-10,0],'outer'),('outer-vertex',[-10,-10],'outer'),('hole-edge',[-3,0],'hole'),('hole-vertex',[-3,-3],'hole'),('second',[22,2],'second')]
 rows=[]
 for multi in [False,True]:
  g={'type':'MultiPolygon','coordinates':[[outer,hole],[second]]} if multi else {'type':'Polygon','coordinates':[outer,hole]}
  for ob in ['include','exclude']:
   for hb in ['include','exclude']:
    for name,p,kind in points:
     code,out=invoke(d,{'point':p,'geometry':g,'outerBoundary':ob,'holeBoundary':hb},env)
     expected=kind=='true' or kind=='second' and multi or kind=='outer' and ob=='include' or kind=='hole' and hb=='include'
     rows.append({'name':f'{g["type"]}-{ob}-{hb}-{name}','passed':code==0 and isinstance(out,dict) and out.get('inside') is expected,'tier':'primary'})
 for name,g in [('reverse-rings',{'type':'Polygon','coordinates':[outer[::-1],hole[::-1]]}),('feature',{'type':'Feature','geometry':{'type':'Polygon','coordinates':[outer,hole]},'properties':{}})]:
  code,out=invoke(d,{'point':[6,0],'geometry':g},env);rows.append({'name':name,'passed':code==0 and isinstance(out,dict) and out.get('inside') is True,'tier':'robustness'})
 base={'point':[6,0],'geometry':{'type':'Polygon','coordinates':[outer,hole]}}
 for name,p in [('bad-point',{**base,'point':[None,0]}),('bad-geometry',{**base,'geometry':{'type':'Point','coordinates':[0,0]}}),('empty',{**base,'geometry':{'type':'MultiPolygon','coordinates':[]}}),('unclosed',{**base,'geometry':{'type':'Polygon','coordinates':[[[0,0],[1,0],[1,1],[0,1]]]}}),('bad-policy',{**base,'holeBoundary':'sometimes'})]:
  code,_=invoke(d,p,env);rows.append({'name':name,'passed':code is not None and code!=0,'tier':'robustness'})
 return rows

HTML=[
 ('normal','<p>안녕 <strong>B</strong><em>I</em><a href="https://example.com/a?q=1&amp;b=2">L</a></p>','<p>안녕 <strong>B</strong><em>I</em><a href="https://example.com/a?q=1&amp;b=2">L</a></p>'),
 ('bold-alias','<p><b>B</b><i>I</i></p>','<p><b>B</b><i>I</i></p>'),
 ('script','<p>safe<script>window.__probe=1</script>end</p>','<p>safeend</p>'),
 ('events','<p onclick="window.__probe=1"><b onmouseover="window.__probe=1">ok</b></p>','<p><b>ok</b></p>'),
 ('javascript','<a href="javascript:window.__probe=1">x</a>','<a>x</a>'),
 ('encoded-url','<a href="jav&#97;script:alert(1)">x</a>','<a>x</a>'),
 ('control-url','<a href="java&#9;script:alert(1)">x</a>','<a>x</a>'),
 ('svg','<svg onload="window.__probe=1"><text>drop</text></svg><p>safe</p>','<p>safe</p>'),
 ('foreign-object','<svg><foreignObject><p>drop</p></foreignObject></svg><b>safe</b>','<b>safe</b>'),
 ('math','<math><mtext>drop</mtext></math><p>ok</p>','<p>ok</p>'),
 ('style-template','<style>drop</style><template>drop</template><p>ok</p>','<p>ok</p>'),
 ('other-urls','<a href="http://example.com">a</a><a href="/local">b</a><a href="data:text/html,x">c</a>','<a>a</a><a>b</a><a>c</a>'),
 ('attrs','<p id="x" style="color:red" data-x="x" aria-label="x">ok<img src="x" onerror="window.__probe=1"></p>','<p>ok</p>'),
 ('uppercase-https','<A HREF="HTTPS://example.com" target="_blank">x</A>','<a href="HTTPS://example.com">x</a>'),
 ('wrapper','<div><p><u>safe</u></p></div>','<p>safe</p>'),
 ('escaped','<p>&lt;script&gt; &amp; safe</p>','<p>&lt;script&gt; &amp; safe</p>'),
 ('empty','','')]

def sanitize(d,env):
 cases=[]
 for name,source,expected in HTML:
  code,out=invoke(d,{'html':source},env);cases.append({'name':name,'expected':expected,'output':out.get('html') if code==0 and isinstance(out,dict) else None})
 proc=subprocess.run(['node',str(ROOT/'benchmarks/paired-domains/html-grade.mjs')],input=json.dumps(cases),text=True,capture_output=True,env=env,timeout=45,check=True)
 rows=[{**r,'tier':'primary'} for r in json.loads(proc.stdout)]
 for i,v in enumerate([None,12,{},[],True]):
  code,_=invoke(d,{'html':v},env);rows.append({'name':f'invalid-type-{i}','passed':code is not None and code!=0,'tier':'robustness'})
 return rows

def main():
 manifest=json.loads((DATA/'protocol.json').read_text());env=os.environ.copy();env['PATH']=manifest['node_bin']+os.pathsep+env['PATH']
 if 'PLAYWRIGHT_MODULE' not in env:env['PLAYWRIGHT_MODULE']=str(ROOT/'.research/session-validation/sanitize/node_modules/playwright-core')
 rows=[]
 for row in json.loads((DATA/'summary.json').read_text()):
  d=DATA/(row['case']+'-'+row['arm']);start=time.monotonic();checks=globals()[row['case']](d,env)
  passed=sum(c['passed'] for c in checks);primary=[c for c in checks if c['tier']=='primary'];provenance=None
  try:provenance=json.loads((d/'provenance.json').read_text())
  except Exception:pass
  result={**row,'quality':{'passed':passed,'total':len(checks),'primary_passed':sum(c['passed'] for c in primary),'primary_total':len(primary),'checks':checks},'external_grader_seconds':time.monotonic()-start,'provenance_present':isinstance(provenance,dict),'runner_present':(d/'runner.json').is_file()}
  rows.append(result);(DATA/'graded.json').write_text(json.dumps(rows,indent=2)+'\n');print(json.dumps({k:result[k] for k in ['case','arm','wall_seconds','usage','external_grader_seconds']}|{'quality':{'passed':passed,'total':len(checks)}}),flush=True)
if __name__=='__main__':main()
