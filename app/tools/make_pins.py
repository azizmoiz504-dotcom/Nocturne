#!/usr/bin/env python3
"""Makes app/auth/people.js: the PINs packed in the app (only their hashes), and the office stock sheet's link.

    python3 -I app/tools/make_pins.py <pins file> [app/auth/people.js] [ready Code.gs to write]

With the third path it also writes the owner's private copy of app/server/Code.gs with these people in it, so
"Set up" in the sheet puts them on the People list and the same PINs work on the sheet (keep that copy private).

The pins file is private (fakhri/app/auth/PINS.txt in the project files, never in this repository). One line each:
    owner, Owner, 123456
    warehouse, Warehouse, 234567
    salesman, Salesman, 345678
    url, https://script.google.com/macros/s/.../exec        (once the office Google Sheet is set up)
    cloud, https://bam-api.<name>.workers.dev               (the BAM cloud server: sign-in with mobile + PIN there)
Lines starting with # are notes. A packed PIN opens the app on any phone, with or without the sheet;
people the owner adds in the app (Stock > People and PINs) live in the sheet instead.
"""
import hashlib, json, re, sys

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else 'app/auth/people.js'
people, url, cloud, seen = [], '', '', set()
for n, line in enumerate(open(src, encoding='utf-8'), 1):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    parts = [p.strip() for p in line.split(',', 2)]
    if parts[0] == 'cloud':
        cloud = line.split(',', 1)[1].strip().rstrip('/')
        if not re.match(r'^https://[a-z0-9.-]+(/[\w-]*)?$', cloud):
            sys.exit('the cloud address must be https://... with no spaces')
        continue
    if parts[0] == 'url':
        url = line.split(',', 1)[1].strip()
        if not re.match(r'^https://script\.google\.com/macros/s/[\w-]+/exec$', url):
            sys.exit('line %d: not a Google Sheet web app link' % n)
        continue
    if len(parts) != 3 or parts[0] not in ('owner', 'salesman', 'warehouse', 'review') or not parts[1] or not re.match(r'^\d{6,8}$', parts[2]):
        sys.exit('line %d: write role, name, PIN (role owner/salesman/warehouse/review, PIN 6 to 8 numbers)' % n)
    if parts[2] in seen:
        sys.exit('line %d: two people have the same PIN' % n)
    seen.add(parts[2])
    people.append({'h': hashlib.sha256(('bam-app|' + parts[2]).encode()).hexdigest(), 'name': parts[1], 'role': parts[0], 'pin': parts[2]})
if not any(p['role'] == 'owner' for p in people):
    sys.exit('there must be an owner PIN')
# the app: one box per person opened only by their PIN (no PIN hash in the file), and the data key that locks the
# balances, customers and prices at build time (auth/key.hex next to people.js: private, never in the repository)
import subprocess, os
here0 = os.path.dirname(os.path.abspath(__file__))
keyf = os.path.join(os.path.dirname(os.path.abspath(out)), 'key.hex')
subprocess.run(['node', os.path.join(here0, 'seal.cjs'), 'people', out, keyf], input=json.dumps({'people': [{'name': p['name'], 'role': p['role'], 'pin': p['pin']} for p in people], 'url': url, 'cloud': cloud}).encode(), check=True)
print('%d people%s -> %s' % (len(people), ', with the sheet link' if url else '', out))
people = [{'h': p['h'], 'name': p['name'], 'role': p['role']} for p in people]
if len(sys.argv) > 3:
    here = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
    code = open(here + '/../server/Code.gs', encoding='utf-8').read()
    assert code.count('var PACKED = [];') == 1
    code = code.replace('var PACKED = [];', 'var PACKED = ' + json.dumps([p for p in people if p['role'] != 'review'], ensure_ascii=False) + ';')
    open(sys.argv[3], 'w', encoding='utf-8').write(code)
    print('the sheet code with %d people -> %s' % (len([p for p in people if p['role'] != 'review']), sys.argv[3]))
