#!/usr/bin/env python3
"""Offline preflight for the official-domain artifact, not a deploy command."""

import argparse
from html.parser import HTMLParser
from pathlib import Path

DJ = ('dj/index.html', 'dj/studio/index.html', 'dj/convidado/index.html')
ARCHIVE = (
    'jornal/jornal-vulcao-monthly-2026-11-30',
    'jornal/cidades/aguas-da-prata/jornal-vulcao-aguas-da-prata-monthly-2026-11-30',
    'jornal/cidades/pocos-de-caldas/jornal-vulcao-pocos-de-caldas-monthly-2026-11-30',
)


class HTMLProfile(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = False
        self.refresh = False

    def handle_starttag(self, tag, attrs):
        if tag == 'title':
            self.title = True
        if tag == 'meta' and any(k == 'http-equiv' and (v or '').strip().lower() == 'refresh' for k, v in attrs):
            self.refresh = True


def validate(root):
    problems = []
    for asset in (*DJ, *(f'{path}{ext}' for path in ARCHIVE for ext in ('.html', '.pdf', '.csv'))):
        try:
            with (root / asset).open('rb') as f:
                prefix = f.read(4096)
                if asset.endswith('.html'):
                    profile = HTMLProfile()
                    # Read the whole HTML page: a long document head may put
                    # its refresh directive beyond the initial format check.
                    with (root / asset).open(encoding='utf-8', errors='replace') as doc:
                        for text in iter(lambda: doc.read(32768), ''):
                            profile.feed(text)
                    profile.close()
                    if profile.refresh:
                        problems.append((asset, 'meta refresh in place of the official page'))
                    elif not profile.title:
                        problems.append((asset, 'HTML title not found'))
                elif asset.endswith('.pdf') and not prefix.startswith(b'%PDF-'):
                    problems.append((asset, 'not identified as PDF'))
                elif asset.endswith('.csv'):
                    header = prefix.decode('utf-8-sig', errors='replace').splitlines()
                    if not header or not any(sep in header[0] for sep in (',', ';', '\t')) or '<' in header[0]:
                        problems.append((asset, 'does not look like a CSV header'))
        except OSError:
            problems.append((asset, 'not present or unreadable'))
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifact', type=Path, help='extracted build artifact or .output/public')
    args = parser.parse_args()
    if not args.artifact.is_dir():
        parser.error('artifact is not a directory')
    issues = validate(args.artifact)
    for route, reason in issues:
        print(f'FAIL /{route}: {reason}')
    if issues:
        print(f'{len(issues)} blockers for self-hosting these routes. No changes made.')
        return 1
    print('Required archive files and DJ entry pages passed the offline check. No changes made.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
