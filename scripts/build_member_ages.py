#!/usr/bin/env python3
"""Put the draft member ages of member_ages.jsonl on the chart's Gradstein and Ogg (1996) scale.

Reads data/members.csv (as build_data.py writes it), data/time_scale.csv, scripts/member_ages.jsonl and
scripts/refs_added.json. Writes data/members.csv again with the age columns filled, appends the works the ages
cite to data/bibliography.csv and data/sources.csv (same ids and rows that build_refs.py and build_data.py give
them), and writes i18n/Member_ages_review.xlsx, the review sheet of all members.

scripts/members_added.jsonl lists members found after the book (draft): id, formation_id, name, before or after
(the id of the member it sits below or above, in the source's order), src, pages, url, note. They are put into
members.csv at that place, with list_status draft and the work that names them in list_bibliography_id and list_pages.

Each line of member_ages.jsonl is one member: id, age (the source's words), stages or frac, src (a key of
refs_added.json), pages, conf (high, medium, low), hand (first or second), via (for second-hand ages), url, note.
  stages: "Stage", "early Stage", "Stage-Stage", "late StageA-early StageB" ...
          modifiers earliest, early, lower, middle, late, upper, latest, lowermost, uppermost.
          early, middle and late take thirds of the stage; earliest and latest the tenth at the end.
  frac:   "Stage:0.3-Stage:0.58", fractions up from the stage base, as the Middle East Geologic Lexicon gives them.
Stage names the 1996 scale lacks are placed on its stages (MODERN below). Ages are kept as the source gives them;
the chart clips them to the formation when it draws them. Every age written here is a draft for review.

Usage: python3 -I scripts/build_member_ages.py DATA_DIR
"""
import csv, json, os, sys

data = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)

# ---------- time scale ----------
TS = {}
for r in csv.DictReader(open(os.path.join(data, 'time_scale.csv'), encoding='utf-8')):
    TS[r['name']] = (float(r['base_ma']), float(r['top_ma']))
TS['Paleocene'] = TS['Palaeocene']
# stages of the current scale that the 1996 scale does not name, placed on its stages
MODERN = {
    'Serpukhovian': TS['Namurian'],
    'Wuchiapingian': (252.5, 249.6), 'Changhsingian': (249.6, 248.2),     # Lopingian = Tatarian
    'Induan': (248.2, 245.0), 'Olenekian': (245.0, 241.7),                # Scythian
    'Gelasian': (2.6, 1.8),                                               # top of the 1996 Piacenzian
    'Tremadocian': TS['Tremadoc'], 'Darriwilian': TS['Llanvirn'],
    'Paibian': (505.0, 501.667), 'Jiangshanian': (501.667, 498.333),       # Furongian = Merioneth, in thirds
    'Cambrian Stage 10': (498.333, 495.0),
}
TS.update(MODERN)
MOD = {'earliest': (0.0, 0.1), 'lowermost': (0.0, 0.1), 'early': (0.0, 1 / 3), 'lower': (0.0, 1 / 3),
       'middle': (1 / 3, 2 / 3), 'late': (2 / 3, 1.0), 'upper': (2 / 3, 1.0), 'latest': (0.9, 1.0), 'uppermost': (0.9, 1.0)}


def span(term):
    """(base, top) of one term such as 'late Caradoc' or 'Kimmeridgian'."""
    if term.strip() in TS:
        return TS[term.strip()]
    w = term.strip().split(' ', 1)
    if len(w) == 2 and w[0].lower() in MOD:
        b, t = TS[w[1]]
        f0, f1 = MOD[w[0].lower()]
        return b - f0 * (b - t), b - f1 * (b - t)
    return TS[term.strip()]


def age_of(rec):
    if rec.get('frac'):
        a, b = rec['frac'].split('-')
        (sa, fa), (sb, fb) = a.split(':'), b.split(':')
        ba, ta = TS[sa]
        bb, tb = TS[sb]
        return ba - float(fa) * (ba - ta), bb - float(fb) * (bb - tb)
    parts = rec['stages'].split('-')
    return span(parts[0])[0], span(parts[-1])[1]


# ---------- works ----------
ADDED = json.load(open(os.path.join(here, 'refs_added.json'), encoding='utf-8'))
WORK = {w['key']: w for w in ADDED['works']}

bib_path = os.path.join(data, 'bibliography.csv')
bib = list(csv.DictReader(open(bib_path, encoding='utf-8')))
bib_cols = list(bib[0].keys())
bid_of = {b['source']: int(b['id']) for b in bib if b['list'] == 'added'}
new_bib = []
for w in ADDED['works']:
    if w.get('existing') or w['key'] in bid_of:
        continue
    bid = len(bib) + len(new_bib) + 1
    bid_of[w['key']] = bid
    new_bib.append({'id': bid, 'short_citation': w['short'], 'authors': w['authors'], 'pub_year': w['year'],
                    'reference': w['reference'], 'doi': w.get('doi', ''), 'list': 'added', 'source': w['key'], 'source_page': ''})
if new_bib:
    with open(bib_path, 'a', newline='', encoding='utf-8') as fh:
        csv.DictWriter(fh, bib_cols, lineterminator='\n').writerows(new_bib)

src_path = os.path.join(data, 'sources.csv')
srcs = list(csv.DictReader(open(src_path, encoding='utf-8')))
have = {s['code'] for s in srcs}
add_src = [{'code': w['key'], 'citation': w['reference'], 'publisher': w['publisher'], 'year': int(w['year']), 'notes': w['notes']}
           for w in ADDED['works'] if not w.get('existing') and w['key'] not in have]
if add_src:
    with open(src_path, 'a', newline='', encoding='utf-8') as fh:
        csv.DictWriter(fh, ['code', 'citation', 'publisher', 'year', 'notes'], lineterminator='\n').writerows(add_src)

# ---------- members ----------
recs = {}
for l in open(os.path.join(here, 'member_ages.jsonl'), encoding='utf-8'):
    if l.strip():
        r = json.loads(l)
        recs[r['id']] = r
forms = {int(f['id']): f for f in csv.DictReader(open(os.path.join(data, 'formations.csv'), encoding='utf-8'))}
CNAME = {c['iso3']: c['name'] for c in csv.DictReader(open(os.path.join(data, 'countries.csv'), encoding='utf-8'))}
mem_path = os.path.join(data, 'members.csv')
mem = list(csv.DictReader(open(mem_path, encoding='utf-8')))
COLS = ['id', 'formation_id', 'name', 'base_ma', 'top_ma', 'age_status', 'age_text', 'age_confidence', 'age_hand',
        'bibliography_id', 'age_pages', 'age_via', 'age_note', 'list_status', 'list_bibliography_id', 'list_pages']
# members found after the book, put in at their place in the source's order
ADD = [json.loads(l) for l in open(os.path.join(here, 'members_added.jsonl'), encoding='utf-8') if l.strip()]
ADDED_BY = {a['id']: a for a in ADD}
mem = [m for m in mem if int(m['id']) not in ADDED_BY]
for a in ADD:
    assert a['src'] in WORK or a['src'] in bid_of, a['src']
    ref = a.get('before', a.get('after'))
    k = next(n for n, m in enumerate(mem) if int(m['id']) == ref)
    assert int(mem[k]['formation_id']) == a['formation_id'], a
    mem.insert(k if 'before' in a else k + 1, {'id': str(a['id']), 'formation_id': str(a['formation_id']), 'name': a['name']})
assert len({m['id'] for m in mem}) == len(mem)
rows, review = [], []
CONF = {'high', 'medium', 'low'}
for m in mem:
    i = int(m['id'])
    f = forms[int(m['formation_id'])]
    fb, ft = float(f['base_ma']), float(f['top_ma'])
    r = recs.get(i)
    out = {k: '' for k in COLS}
    out.update(id=m['id'], formation_id=m['formation_id'], name=m['name'])
    note = ''
    a = ADDED_BY.get(i)
    if a:
        out.update(list_status='draft', list_bibliography_id=bid_of[a['src']], list_pages=a.get('pages', ''))
    if r:
        assert r['conf'] in CONF and r['hand'] in ('first', 'second'), r
        assert r['src'] in WORK or r['src'] in bid_of, r['src']
        b, t = age_of(r)
        assert b > t, (i, b, t)
        ob, ot = min(b, fb), max(t, ft)
        notes = [r.get('note', '')]
        if ob <= ot:
            notes.append('Outside the formation range used on the chart (%.1f-%.1f Ma), so it is not drawn.' % (fb, ft))
        elif b > fb + 0.05 or t < ft - 0.05:
            notes.append('Drawn only where it overlaps the formation range used on the chart (%.1f-%.1f Ma).' % (fb, ft))
        note = ' '.join(n for n in notes if n)
        out.update(base_ma='%.2f' % b, top_ma='%.2f' % t, age_status='draft', age_text=r['age'], age_confidence=r['conf'],
                   age_hand=r['hand'], bibliography_id=bid_of[r['src']], age_pages=r.get('pages', ''), age_via=r.get('via', ''), age_note=note)
    if a and a.get('note'):
        note = ' '.join(n for n in [a['note'], note] if n)
        out['age_note'] = note
    rows.append(out)
    review.append((i, m['name'], f['name'], CNAME.get(f['country_iso3'], f['country_iso3']), fb, ft, round(b, 2) if r else None, round(t, 2) if r else None, r['age'] if r else 'Age not known',
                   WORK[r['src']]['short'] if r else '', r.get('pages', '') if r else '', r['conf'] if r else '',
                   ('second-hand' if r['hand'] == 'second' else 'first-hand') if r else '', r.get('via', '') if r else '',
                   note, r.get('url', '') if r else '', 'yes' if a else '', WORK[a['src']]['short'] if a else '',
                   a.get('pages', '') if a else '', a.get('url', '') if a else ''))
with open(mem_path, 'w', newline='', encoding='utf-8') as fh:
    wr = csv.DictWriter(fh, COLS, lineterminator='\n')
    wr.writeheader()
    wr.writerows(rows)

dated = sum(1 for r in rows if r['age_status'])
print('members', len(rows), 'dated', dated, 'not known', len(rows) - dated, 'new works', len(new_bib))

# ---------- review sheet ----------
try:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
except ImportError:
    sys.exit('openpyxl is not installed: the review sheet was not written')
wb = Workbook()
ws = wb.active
ws.title = 'Member ages (draft)'
head = ['Member id', 'Member', 'Formation', 'Country', 'Formation base (Ma)', 'Formation top (Ma)',
        'Proposed base (Ma)', 'Proposed top (Ma)', 'Age as given by the source', 'Source', 'Pages',
        'Confidence', 'First- or second-hand', 'Taken from (second-hand)', 'Notes', 'Link read',
        'New member (draft)', 'Member listed in', 'Listed on', 'Member link read']
ws.append(head)
for c in ws[1]:
    c.font = Font(bold=True, color='FFFFFF')
    c.fill = PatternFill('solid', fgColor='1F3A5F')
    c.alignment = Alignment(wrap_text=True, vertical='top')
FILL = {'high': 'E2F0D9', 'medium': 'FFF2CC', 'low': 'FCE4D6', '': 'EDEDED'}
for r in review:
    ws.append([x if x is not None else '' for x in r])
    row = ws.max_row
    for c in ws[row]:
        c.alignment = Alignment(wrap_text=True, vertical='top')
    for col in (5, 6, 7, 8):
        ws.cell(row, col).number_format = '0.00'
    ws.cell(row, 12).fill = PatternFill('solid', fgColor=FILL[r[11]])
    if not r[9]:
        ws.cell(row, 9).font = Font(italic=True, color='7F7F7F')
widths = [9, 26, 26, 16, 10, 10, 10, 10, 48, 26, 22, 11, 13, 40, 44, 40, 11, 26, 22, 40]
for i, w in enumerate(widths):
    ws.column_dimensions[chr(65 + i)].width = w
ws.freeze_panes = 'C2'
ws.auto_filter.ref = ws.dimensions
k = wb.create_sheet('Read me')
for line in [
    'Draft ages for the members of the Arabian Plate stratigraphic columns, for review.',
    'Every age here is a draft. It is shown on the site with a Draft mark until the team checks it.',
    'Ages are put on the Gradstein and Ogg (1996) time scale that the chart uses, from the stage or stage fraction the source gives.',
    'Early, middle and late take thirds of a stage; earliest and latest take its first or last tenth.',
    'Stages the 1996 scale does not name: Wuchiapingian and Changhsingian are placed in the Tatarian, Induan and Olenekian in the Scythian, Serpukhovian as the Namurian.',
    'Confidence: high = the source dates this member directly; medium = dated but broad, or one step removed; low = an age of the same unit in another country, or of the formation as a whole.',
    'Second-hand: the work read repeats an age from another work, named in the column Taken from.',
    'Members with no reliable age found stay Age not known. Nothing was guessed.',
    'Proposed base and top are the source age on the 1996 scale; the chart draws only the part inside the formation range.',
    'Modern stages: Tremadocian is the 1996 Tremadoc, Darriwilian the 1996 Llanvirn; Paibian, Jiangshanian and Cambrian Stage 10 take thirds of the 1996 Merioneth.',
    'New member (draft) = yes: the member is not in Sharland et al. (2001); it was added from the work in Member listed in, at the place that work gives it.',
]:
    k.append([line])
k.column_dimensions['A'].width = 150
xlsx = os.path.join(root, 'i18n', 'Member_ages_review.xlsx')
wb.save(xlsx)
print(xlsx)
