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
Lines starting with # are notes. A packed PIN opens the app on any phone, with or without the sheet;
people the owner adds in the app (Stock > People and PINs) live in the sheet instead.
"""
import hashlib, json, re, sys

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else 'app/auth/people.js'
people, url, seen = [], '', set()
for n, line in enumerate(open(src, encoding='utf-8'), 1):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    parts = [p.strip() for p in line.split(',', 2)]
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
    people.append({'h': hashlib.sha256(('bam-app|' + parts[2]).encode()).hexdigest(), 'name': parts[1], 'role': parts[0]})
if not any(p['role'] == 'owner' for p in people):
    sys.exit('there must be an owner PIN')
open(out, 'w', encoding='utf-8').write('/* made by app/tools/make_pins.py: PIN hashes only */\nwindow.FT_AUTH = ' + json.dumps({'people': people, 'url': url}, ensure_ascii=False) + ';\n')
print('%d people%s -> %s' % (len(people), ', with the sheet link' if url else '', out))
if len(sys.argv) > 3:
    here = __import__('os').path.dirname(__import__('os').path.abspath(__file__))
    code = open(here + '/../server/Code.gs', encoding='utf-8').read()
    assert code.count('var PACKED = [];') == 1
    code = code.replace('var PACKED = [];', 'var PACKED = ' + json.dumps([p for p in people if p['role'] != 'review'], ensure_ascii=False) + ';')
    open(sys.argv[3], 'w', encoding='utf-8').write(code)
    print('the sheet code with %d people -> %s' % (len([p for p in people if p['role'] != 'review']), sys.argv[3]))
