"""Customer balances for the app, from a Tally export (who owes the shop how much).

usage: python3 -I app/tools/acct_import.py <shop> <export.xlsx|.xls|.csv> [--as-of YYYY-MM-DD]
   shop: fakhri, bam, mabrook or me

Reads the usual Tally reports saved to Excel:
  - Group Summary / Group Outstandings of Sundry Debtors: one line per customer with its closing balance
    (one amount column, or Debit and Credit columns, or amounts written "12,345.00 Dr");
  - Bills Receivable / Ledger Outstandings: one line per unpaid bill (date, ref, party, pending amount,
    due on, overdue by days). The bills are added up per customer, with the overdue part and the oldest bill.
Writes app/acct/balances.js (private, never committed) and keeps the other shops' balances that are already in it.
A copy goes to the project files (fakhri/app/acct/) so the next build has it.
"""
import csv, datetime as dt, json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'acct', 'balances.js')
MASTER = '/mnt/project-files/fakhri/app/acct/balances.js'
if os.environ.get('ACCT_OUT'):      # tests: write here and leave the real files alone
    OUT, MASTER = os.environ['ACCT_OUT'], ''
SHOPS = ('fakhri', 'bam', 'mabrook', 'me')
OD_DAYS = 60                         # unpaid longer than this = overdue (when Tally has no credit days)


def rows_of(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == '.csv':
        with open(path, encoding='utf-8-sig', errors='replace') as f:
            return [list(r) for r in csv.reader(f)]
    if ext == '.xls':
        try:
            import xlrd
        except ImportError:
            sys.exit('This is an old .xls file. Open it in Excel and save it as .xlsx, or install xlrd.')
        ws = xlrd.open_workbook(path).sheet_by_index(0)
        out = []
        for i in range(ws.nrows):
            r = []
            for j, c in enumerate(ws.row(i)):
                if c.ctype == xlrd.XL_CELL_DATE:
                    r.append(dt.datetime(*xlrd.xldate_as_tuple(c.value, ws.book.datemode)))
                else:
                    r.append(c.value)
            out.append(r)
        return out
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    best = None
    for ws in wb.worksheets:      # the sheet with the most filled lines is the report
        rs = [list(r) for r in ws.iter_rows(values_only=True)]
        n = sum(1 for r in rs if any(c not in (None, '') for c in r))
        if best is None or n > best[0]:
            best = (n, rs)
    return best[1] if best else []


def txt(c):
    return re.sub(r'\s+', ' ', str(c)).strip() if c is not None else ''


def money(c):
    """12345.5 / '12,345.50' / '12,345.50 Dr' / '(1,000)' / '1,000.00 Cr' -> number, Cr negative; None if not an amount"""
    if c is None or c == '':
        return None
    if isinstance(c, (int, float)):
        return float(c)
    s = txt(c)
    m = re.fullmatch(r'(?:AED\s*)?(-)?\(?([\d,]+(?:\.\d+)?)\)?\s*(Dr|Cr)?\.?', s, re.I)
    if not m:
        return None
    v = float(m.group(2).replace(',', ''))
    if m.group(1) or s.startswith('(') or (m.group(3) or '').lower() == 'cr':
        v = -v
    return v


def date_of(c):
    if isinstance(c, dt.datetime):
        return c.date()
    if isinstance(c, dt.date):
        return c
    s = txt(c)
    for f in ('%d-%b-%y', '%d-%b-%Y', '%d/%m/%Y', '%d/%m/%y', '%d-%m-%Y', '%Y-%m-%d', '%d %b %Y', '%d-%B-%Y', '%d %B %Y'):
        try:
            return dt.datetime.strptime(s, f).date()
        except ValueError:
            pass
    return None


NAME = re.compile(r"particulars|party|name|ledger|customer|account", re.I)
AMT = re.compile(r"closing|balance|pending|amount|outstanding|debit|\bdr\b", re.I)
SKIP = re.compile(r"^(grand\s+)?total\b|^sundry debtors$|^opening balance|^closing balance|^current total|^sub ?total", re.I)


def find_header(rows):
    for i, r in enumerate(rows[:40]):
        cells = [txt(c) for c in r]
        if any(NAME.search(c) for c in cells) and any(AMT.search(c) for c in cells):
            # a two-line header: "Closing Balance" over "Debit | Credit"
            if i + 1 < len(rows):
                nxt = [txt(c) for c in rows[i + 1]]
                if any(re.fullmatch(r'debit|credit|dr|cr', c, re.I) for c in nxt):
                    cells = [(a + ' ' + b).strip() for a, b in zip(cells + [''] * len(nxt), nxt + [''] * len(cells))]
                    return i + 1, cells
            return i, cells
    sys.exit('Could not find the column titles (Particulars / Party name and an amount). Is this a Tally debtors report?')


def as_of_from(rows):
    for r in rows[:12]:
        s = ' '.join(txt(c) for c in r)
        m = re.findall(r'(\d{1,2}[-/ ][A-Za-z]{3,9}[-/ ]\d{2,4}|\d{1,2}/\d{1,2}/\d{2,4})', s)
        if m:
            d = date_of(m[-1].replace(' ', '-'))
            if d:
                return d
    return None


def sheets_of(path):
    """every sheet of an Excel export (Tally puts one emirate or group per sheet), or the one table of a csv/xls"""
    if os.path.splitext(path)[1].lower() != '.xlsx':
        return [('', rows_of(path))]
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = []
    for ws in wb.worksheets:
        rs = [list(r) for r in ws.iter_rows(values_only=True)]
        if any(any(c not in (None, '') for c in r) for r in rs):
            out.append((ws.title, rs))
    return out


def main():
    a = sys.argv[1:]
    as_of = None
    if '--as-of' in a:
        k = a.index('--as-of'); as_of = dt.date.fromisoformat(a[k + 1]); del a[k:k + 2]
    if len(a) != 2 or a[0] not in SHOPS:
        sys.exit(__doc__)
    shop, path = a

    acc, order, head, used = {}, [], None, None
    pending = []                      # (sheet, name, amount, bill date, due date, Tally's overdue days)
    for sheet, rows in sheets_of(path):
        try:
            hi, head = find_header(rows)
        except SystemExit:
            continue
        low = [h.lower() for h in head]
        col = lambda pat: next((j for j, h in enumerate(low) if re.search(pat, h)), None)
        c_name = col(r"party|particulars|customer|ledger|name|account")
        c_dr = col(r"\bdebit\b|\bdr\b")
        c_cr = col(r"\bcredit\b|\bcr\b")
        c_amt = col(r"pending|closing|balance|outstanding|amount") if c_dr is None else None
        c_od = col(r"overdue")
        c_due = col(r"due\s*(on|date)")
        c_date = col(r"^date$|bill date")
        c_ref = col(r"ref|bill\s*no|voucher\s*no|vch\s*no")
        used = (c_name, c_amt, c_dr, c_cr, c_od, c_due, c_date)
        region = re.sub(r'\s*receivables?$|\s*debtors$|^sheet\d*$', '', sheet, flags=re.I).strip()
        region = region if len(region) <= 3 else region.title()   # UAQ stays UAQ
        party = ''
        for r in rows[hi + 1:]:
            r = list(r) + [None] * len(head)
            name = txt(r[c_name])
            bill_row = c_date is not None and date_of(r[c_date]) is not None
            if name and SKIP.search(name):
                party = ''; continue
            if c_dr is not None:
                if money(r[c_dr]) is None and (c_cr is None or money(r[c_cr]) is None):
                    if name: party = name          # a party heading with its bills under it
                    continue
                v = abs(money(r[c_dr]) or 0.0) - abs((money(r[c_cr]) if c_cr is not None else 0.0) or 0.0)
            else:
                v = money(r[c_amt])
                if v is None:
                    if name: party = name
                    continue
            if not name:
                # Tally's bill-wise layout: party heading, its bills (no name), then a subtotal line (no date)
                if not bill_row or not party:
                    continue
                name = party
            elif c_date is not None and not bill_row and party == name:
                continue
            pending.append((region, name, v, date_of(r[c_date]) if bill_row else None,
                            date_of(r[c_due]) if c_due is not None else None,
                            txt(r[c_od]) if c_od is not None else '',
                            txt(r[c_ref]) if c_ref is not None and bill_row else ''))
    if head is None:
        sys.exit('Could not find the column titles (Particulars / Party name and an amount). Is this a Tally debtors report?')
    if as_of is None:                 # the day of the newest bill: Tally's "overdue by days" counts to the report's last day, often far ahead
        ds = [p[3] for p in pending if p[3]]
        as_of = max(ds) if ds else dt.date.fromtimestamp(os.path.getmtime(path))
    # Tally often sets a bill's due date to the bill's own date (no credit days). Such a bill is overdue once it is
    # unpaid for more than OD_DAYS days; a bill with real credit days in Tally is overdue after its own due date.
    for region, name, v, d, due, odtxt, ref in pending:
        if name not in acc:
            acc[name] = {'v': 0.0, 'od': None, 'days': None, 'bills': 0, 'reg': region, 'age': [0.0] * 4, 'aged': False, 'list': []}
            order.append(name)
        x = acc[name]
        x['v'] += v
        x['bills'] += 1
        late = None
        if d and (not due or due == d):
            late = (as_of - d).days - OD_DAYS
        elif due:
            late = (as_of - due).days
        elif odtxt and not d:
            m = re.search(r'-?\d+', odtxt); late = int(m.group()) if m else None
        if late is not None:
            x['od'] = (x['od'] or 0.0) + (v if late > 0 and v > 0 else 0.0)
        age = (as_of - d).days if d else late
        if age is not None and v > 0:
            x['days'] = max(x['days'] or 0, age)
        if d:
            # one bill: date, bill number, amount, due date (only when Tally gives it credit days)
            x['list'].append([d.isoformat(), ref, round(v, 2)] + ([due.isoformat()] if due and due != d else []))
            x['aged'] = True
            x['age'][0 if age <= 30 else 1 if age <= 60 else 2 if age <= 90 else 3] += v
    for x in acc.values():
        # money paid on account / credit notes clear the oldest bills first
        a = x['age']; neg = -sum(z for z in a if z < 0); a[:] = [max(z, 0.0) for z in a]
        for i in (3, 2, 1, 0):
            k = min(a[i], neg); a[i] -= k; neg -= k
        if x['od'] is not None:
            x['od'] = max(0.0, min(x['od'], x['v']))
    c_name, c_amt, c_dr, c_cr, c_od, c_due, c_date = used

    bill_wise = any(x['bills'] > 1 for x in acc.values()) or c_od is not None or c_due is not None
    lines = []
    for n in order:
        x = acc[n]
        lines.append([n, round(x['v'], 2), None if x['od'] is None else round(x['od'], 2),
                      x['days'] if x['days'] and x['days'] > 0 else (0 if x['days'] is not None else None),
                      x['bills'] if bill_wise else None, x['reg'] or None,
                      [round(z, 2) for z in x['age']] if x['aged'] else None,
                      sorted(x['list']) or None])
    if not lines:
        sys.exit('No customer lines found under the column titles.')

    data = {}
    for src in (OUT, MASTER):
        if src and os.path.isfile(src):
            m = re.search(r'window\.ACCT\s*=\s*(\{.*\})\s*;?\s*$', open(src, encoding='utf-8').read(), re.S)
            if m:
                data = json.loads(m.group(1)); break
    data[shop] = {'at': as_of.isoformat(), 'l': lines}
    js = ('/* Customer balances from Tally, per shop: [name, balance (above 0 = owes us), overdue, oldest bill in days, open bills, emirate/sheet, unpaid by age [0-30, 31-60, 61-90, 90+ days], bills [[date, bill no, amount, due date if credit days]]].\n'
          '   PRIVATE: made by app/tools/acct_import.py, never committed. */\n'
          'window.ACCT = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'w', encoding='utf-8').write(js)
    if MASTER and os.path.isdir('/mnt/project-files/fakhri/app'):
        os.makedirs(os.path.dirname(MASTER), exist_ok=True)
        shutil.copyfile(OUT, MASTER)

    due = [l for l in lines if l[1] > 0.004]
    od = [l for l in lines if (l[2] or 0) > 0]
    print('%s: %d customers as of %s. Owe us: %d, AED %s. Overdue: %d, AED %s. Advance: %d.' % (
        shop, len(lines), as_of, len(due), format(sum(l[1] for l in due), ',.2f'), len(od),
        format(sum(l[2] for l in od), ',.2f'), sum(1 for l in lines if l[1] < -0.004)))
    print('columns used: name=%r amount=%r debit=%r credit=%r overdue=%r due=%r date=%r' % tuple(
        head[c] if c is not None else None for c in (c_name, c_amt, c_dr, c_cr, c_od, c_due, c_date)))
    for l in sorted(due, key=lambda l: -l[1])[:5]:
        print('  %-50s %14s' % (l[0][:50], format(l[1], ',.2f')))


if __name__ == '__main__':
    main()
