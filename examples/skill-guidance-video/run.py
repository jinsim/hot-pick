"""One local application of the inspected, commit-pinned ffmpeg-skill scripts."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
source = Path(sys.argv[1]).resolve()
work = root / 'work'
work.mkdir(exist_ok=True)

def run(argv, name, document=False):
    p = subprocess.run(argv, cwd=root, text=True, capture_output=True, timeout=120)
    (work / (name + '.stdout')).write_text(p.stdout)
    (work / (name + '.stderr')).write_text(p.stderr)
    if p.returncode:
        raise RuntimeError(f'{name} failed (exit {p.returncode}); see local work evidence')
    return json.loads(p.stdout) if document else p.stdout

# Synthetic fixture creation is not the application under test.
input_file = work / 'input.mkv'
if not input_file.exists():
    run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=160x90:rate=24:duration=1',
         '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=1',
         '-c:v','ffv1','-pix_fmt','yuv444p','-c:a','pcm_s16le',
         '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',
         '-shortest','work/input.mkv'], 'fixture')
before = hashlib.sha256(input_file.read_bytes()).hexdigest()
output = work / 'web.mp4'
if output.exists():
    raise RuntimeError('Existing output preserved; remove only this generated web.mp4 before replay')
probe = run(['python3',str(source/'scripts/probe.py'),'work/input.mkv','--json'], 'skill-probe', True)
args = ['python3',str(source/'scripts/export.py'),'work/input.mkv','--preset','youtube',
        '--no-scale','--no-normalize','--no-hw','-o','work/web.mp4']
plan = run(args + ['--dry-run','--json'], 'skill-dry-run', True)
assert not output.exists(), 'Dry run wrote an output'
result = run(args + ['--json'], 'skill-export', True)
measured={x['step']:x.get('ok') for x in result.get('verification',[])}
assert all(measured.get(k) is True for k in ['codec','streams','stream_lengths','decode']), 'Requested producer checks failed'
check = run(['python3',str(source/'scripts/check.py'),'work/web.mp4','--json'], 'skill-check', True)
assert hashlib.sha256(input_file.read_bytes()).hexdigest() == before
(work/'source-sha256.txt').write_text(before+'\n')
(work/'player.html').write_text('<!doctype html><meta charset="utf-8"><video src="web.mp4" muted playsinline controls></video>')
print(json.dumps({'producer_verified':result.get('verified'),'producer_unverified':result.get('unverified'),'producer_notes':result.get('notes'),'dry_run_wrote_nothing':True,
                  'source_preserved':True,'profile':'youtube codec family, original frame size and audio gain',
                  'qualification':'General web playback test; no YouTube upload certification claimed.'}))
