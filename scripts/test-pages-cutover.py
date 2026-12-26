#!/usr/bin/env python3
"""Exercise the offline cutover preflight on synthetic files only."""

from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

script = Path(__file__).with_name('check-pages-cutover.py')

with TemporaryDirectory() as temp:
    root = Path(temp)
    urls = ('jornal/jornal-vulcao-monthly-2026-11-30',
            'jornal/cidades/pocos-de-caldas/jornal-vulcao-pocos-de-caldas-monthly-2026-11-30',
            'jornal/cidades/aguas-da-prata/jornal-vulcao-aguas-da-prata-monthly-2026-11-30')
    for name in ('dj/index.html', 'dj/studio/index.html', 'dj/convidado/index.html',
                 *(x + '.html' for x in urls)):
        p = root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text('<!doctype html><html><head><title>Fixture</title></head></html>', encoding='utf-8')
    for name in urls:
        (root / (name + '.pdf')).write_bytes(b'%PDF-fixture')
        (root / (name + '.csv')).write_bytes(b'date,source\n')
    cmd = [sys.executable, script, root]
    passed = subprocess.run(cmd, capture_output=True, check=True, text=True)
    assert 'passed the offline check' in passed.stdout
    (root / 'dj/studio/index.html').write_text('<title>Moved</title>' + '<!--' + ('x' * 4200) + '--><META content="0;url=/dj/studio/" HTTP-EQUIV=" Refresh ">', encoding='utf-8')
    (root / (urls[0] + '.pdf')).unlink()
    (root / (urls[1] + '.csv')).write_text('<!doctype html>', encoding='utf-8')
    failed = subprocess.run(cmd, capture_output=True, check=False, text=True)
    assert failed.returncode == 1, failed
    for expected in ('meta refresh', 'not present', 'does not look like a CSV header', '3 blockers'):
        assert expected in failed.stdout, failed
print('Pages cutover preflight checks passed with synthetic artifacts.')
