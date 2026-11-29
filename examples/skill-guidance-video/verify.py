"""Independent file/stream verifier; does not trust the skill's verified flag."""
import hashlib
import json
from pathlib import Path
import struct
import subprocess

root = Path(__file__).resolve().parent
work = root/'work'
def probe(name):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(work/name)],text=True))
a,b = probe('input.mkv'),probe('web.mp4')
av=next(s for s in a['streams'] if s['codec_type']=='video')
v=next(s for s in b['streams'] if s['codec_type']=='video')
sound=next(s for s in b['streams'] if s['codec_type']=='audio')
checks={
 'input_requires_conversion':av['codec_name']!='h264',
 'h264_video':v['codec_name']=='h264',
 'yuv420p_pixels':v['pix_fmt']=='yuv420p',
 'aac_audio':sound['codec_name']=='aac',
 'audio_48khz':int(sound['sample_rate'])==48000,
 'frame_preserved':(v['width'],v['height'])==(av['width'],av['height']),
 'duration_preserved':abs(float(a['format']['duration'])-float(b['format']['duration']))<0.15,
 'av_timestamp_alignment':abs(float(v.get('start_time',0))-float(sound.get('start_time',0)))<0.1,
 'source_preserved':hashlib.sha256((work/'input.mkv').read_bytes()).hexdigest()==(work/'source-sha256.txt').read_text().strip(),
}
raw=(work/'web.mp4').read_bytes();boxes=[];pos=0
while pos+8<=len(raw):
 size,kind=struct.unpack_from('>I4s',raw,pos)
 if size==1:size=struct.unpack_from('>Q',raw,pos+8)[0]
 if size==0:size=len(raw)-pos
 if size<8 or pos+size>len(raw):raise ValueError('Invalid MP4 box')
 boxes.append(kind.decode('ascii'));pos+=size
checks['faststart']=boxes.index('moov')<boxes.index('mdat')
assert all(checks.values()),checks
result={'checks':checks,'video':{k:v[k] for k in ['codec_name','pix_fmt','width','height']},
        'audio':{k:sound[k] for k in ['codec_name','sample_rate']},'duration':float(b['format']['duration']),
        'mp4_box_order':boxes,'scope':'Metadata/timestamp checks, not perceptual sync or all-browser certification.'}
(root/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'passed':len(checks),'failed':0}))
