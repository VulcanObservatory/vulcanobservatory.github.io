#!/usr/bin/env python3
"""Validate the exact staged repository snapshot and write its R2 manifest."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

commit, stage_arg, manifest = sys.argv[1:]
stage = Path(stage_arg)


def git(*args):
    return subprocess.check_output(['git', *args])


object_format = git('rev-parse', '--show-object-format').decode('ascii').strip()
tree = git('rev-parse', f'{commit}^{{tree}}').decode('ascii').strip()
files = {}
for record in git('ls-tree', '-r', '-z', commit).split(b'\0'):
    if not record:
        continue
    metadata, path = record.split(b'\t', 1)
    mode, kind, oid = metadata.split()
    if kind == b'blob' and mode != b'120000':
        files[os.fsdecode(path)] = oid.decode('ascii')

staged = {
    path.relative_to(stage).as_posix(): path
    for path in stage.rglob('*')
    if not path.is_symlink() and path.is_file()
}
if staged.keys() != files.keys():
    raise SystemExit('R2 snapshot file list differs from the selected Git tree; nothing uploaded.')

for name, path in staged.items():
    digest = hashlib.new(object_format)
    digest.update(f'blob {path.stat().st_size}\0'.encode('ascii'))
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != files[name]:
        raise SystemExit('R2 snapshot has transformed file contents; nothing uploaded.')

with open(manifest, 'w', encoding='utf-8') as f:
    json.dump({
        'tree': tree, 'commit': commit, 'files': files, 'pending': False,
    }, f)
