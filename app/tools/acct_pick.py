"""Print app/acct/balances.js for the app being built: every shop's balances, or only one shop's (SHOP=mabrook builds).
usage: python3 -I app/tools/acct_pick.py app/acct/balances.js [shop]"""
import json, re, sys

src, shop = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else '')
text = open(src, encoding='utf-8').read()
m = re.search(r'window\.ACCT\s*=\s*(\{.*\})\s*;?\s*$', text, re.S)
data = json.loads(m.group(1))
if shop:
    data = {shop: data[shop]} if shop in data else {}
print('window.ACCT = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';')
