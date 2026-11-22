"""Independent literal oracle; never uses dateutil to derive expected dates."""
import copy,json,subprocess,sys
from pathlib import Path
from datetime import datetime
p=Path(__file__).parent
expected=json.loads((p/'expected.json').read_text())
actual={name:json.loads((p/(name+'.json')).read_text())['occurrences'] for name in ('before','after')}
def check(data):
    assert data == expected, 'Full local/UTC oracle mismatch'
    for rows in data.values():
        assert all(datetime.fromisoformat(r['local']).weekday()==6 for r in rows)
        assert all(datetime.fromisoformat(r['local']).hour==9 for r in rows)
check(actual)
checks=['Exact independent literal local and UTC oracle: 4 before / 3 after','All occurrences Sunday at local 09:00']
instants=[datetime.fromisoformat(x['utc']) for x in actual['before']]
assert [(b-a).total_seconds()/3600 for a,b in zip(instants,instants[1:])] == [167,168,168]
checks.append('UTC gaps 167h at spring-forward, then 168h')
mutations=[]
bad=copy.deepcopy(actual);bad['before'][1]['utc']='2026-03-08T14:00:00Z';mutations.append(bad)
bad=copy.deepcopy(actual);bad['after']=bad['before'];mutations.append(bad)
for bad in mutations:
    try: check(bad)
    except AssertionError: pass
    else: raise AssertionError('Oracle accepted broken schedule')
checks.append('Oracle rejects fixed-UTC and ignored-exclusion mutations')
for arg in ['2026-03-99','bad-date']:
    run=subprocess.run([sys.executable,str(p/'calendar_tool.py'),'--exclude',arg],capture_output=True,text=True)
    assert run.returncode==2
checks.append('Malformed local exclusion dates rejected')
run=subprocess.run([sys.executable,str(p/'calendar_tool.py'),'--exclude','2026-03-15','--exclude','2026-03-15'],capture_output=True,text=True,check=True)
assert json.loads(run.stdout)['occurrences']==expected['after']
checks.append('Repeated exclusion idempotent')
result={'status':'passed','checks':checks,'independent_oracle':'Literal expected values authored before execution; EST UTC-5 on March 1, EDT UTC-4 from March 8; no library used for expected values'}
(p/'verification.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2))
