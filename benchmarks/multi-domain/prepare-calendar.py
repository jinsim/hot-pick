"""Verify the downloaded six wheel and prepare local timezone data for replay."""
import hashlib
import json
from pathlib import Path
import sys
from zoneinfo import TZPATH

root = Path(__file__).resolve().parent / 'calendar'
pins = json.loads((root / 'source-review.json').read_text())['pins']
wheel = root / 'wheels/six-1.17.0-py2.py3-none-any.whl'
if not wheel.is_file():
    sys.exit('Download six==1.17.0 as documented in README.html before preparing.')
wheel_hash = hashlib.sha256(wheel.read_bytes()).hexdigest()
if wheel_hash != pins['six_wheel_sha256']:
    sys.exit('Downloaded six wheel checksum differs from inspected dependency.')
zone = next((Path(p) / 'America/New_York' for p in TZPATH if (Path(p) / 'America/New_York').is_file()), None)
if zone is None:
    sys.exit('Install an IANA timezone database; America/New_York TZif was not found.')
raw = zone.read_bytes()
(root / 'deps').mkdir(exist_ok=True)
(root / 'deps/New_York.tzif').write_bytes(raw)
zone_hash = hashlib.sha256(raw).hexdigest()
manifest = {'six_wheel_sha256': wheel_hash, 'New_York_tzif_sha256': zone_hash,
            'same_tzif_as_observed_execution': zone_hash == pins['New_York_tzif_sha256'],
            'qualification': 'A different TZif is a different replay environment; the literal date oracle must still pass.'}
(root / '.hot-pick').mkdir(exist_ok=True)
(root / '.hot-pick/prerequisites.json').write_text(json.dumps(manifest, indent=2) + '\n')
print(json.dumps(manifest, indent=2))
