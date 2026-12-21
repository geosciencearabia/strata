#!/usr/bin/env python3
"""Build the draft type localities table from scripts/type_localities.jsonl.

Usage: python3 -I scripts/build_type_localities.py <project_dir>

Each line of the jsonl is one type locality (or type section) of a formation or member name, found by web search:
  kind      formation | member
  name      the unit name exactly as in formations.csv or members.csv (all units with that name get the row;
            a member name can be limited to one formation with "formation")
  formation optional, for a member: the formation name it belongs to
  place     the place as the source gives it (well, wadi, jabal, town, section)
  country   ISO3 of the country the place is in
  lat, lon  decimal degrees, or null when no reliable position was found (then no pin is shown)
  coords    the coordinates as written in the source, if any
  located   where the position comes from: "source" (the cited work gives it) or a short note
  ref       key of a work added to the bibliography (refs_tl.json or earlier, e.g. MEGL), or bib:<id> for a row of the book's list
  pages     page(s) in that work
  conf      high | medium | low
  note      short note for the reviewers

Writes data/type_localities.csv (one row per unit), adds new works to bibliography.csv and sources.csv once
(the script can be run again), and writes i18n/Type_localities_review.xlsx for the team.
"""
import csv, json, os, sys

ROOT = sys.argv[1]
D = os.path.join(ROOT, 'data')
S = os.path.join(ROOT, 'scripts')
COLS = ['id', 'unit_kind', 'unit_id', 'unit_name', 'formation_name', 'country_iso3', 'place', 'lat', 'lon', 'coords_text',
        'located_from', 'bibliography_id', 'pages', 'confidence', 'status', 'note']


def read(name):
    with open(os.path.join(D, name), newline='', encoding='utf-8') as fh:
        return list(csv.DictReader(fh))


def write(name, rows, cols):
    with open(os.path.join(D, name), 'w', newline='', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, fieldnames=cols, lineterminator='\n')
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, '') for k in cols})


forms = read('formations.csv')
mems = read('members.csv')
fby = {f['id']: f for f in forms}
bib = read('bibliography.csv')
bib_cols = list(bib[0].keys())
src = read('sources.csv')
src_cols = list(src[0].keys())
refs = json.load(open(os.path.join(S, 'refs_tl.json'), encoding='utf-8'))

# new works: added once (same layout as build_member_ages.py), keyed by the source code kept in bibliography.source
by_key = {b['source']: b for b in bib if b['list'] == 'added'}
codes = {r['code'] for r in src}
next_id = max(int(b['id']) for b in bib) + 1
for w in refs['works']:
    if w['key'] not in by_key:
        row = {'id': str(next_id), 'short_citation': w['short'], 'authors': w['authors'], 'pub_year': str(w['year']),
               'reference': w['reference'], 'doi': w.get('doi', ''), 'list': 'added', 'source': w['key'], 'source_page': ''}
        bib.append(row)
        by_key[w['key']] = row
        next_id += 1
    if w['key'] not in codes:
        src.append({'code': w['key'], 'citation': w['reference'], 'publisher': w.get('publisher', ''), 'year': str(w['year']), 'notes': 'Draft type localities.'})
        codes.add(w['key'])
write('bibliography.csv', bib, bib_cols)
write('sources.csv', src, src_cols)

out = []
for line in open(os.path.join(S, 'type_localities.jsonl'), encoding='utf-8'):
    line = line.strip()
    if not line:
        continue
    t = json.loads(line)
    b = next((x for x in bib if x['id'] == t['ref'][4:]), None) if t['ref'].startswith('bib:') else by_key.get(t['ref'])
    if b is None:
        raise SystemExit('Unknown reference key: ' + t['ref'])
    if t['kind'] == 'formation':
        units = [(f['id'], f['name'], f['name']) for f in forms if f['name'] == t['name']]
    else:
        units = [(m['id'], m['name'], fby[m['formation_id']]['name']) for m in mems
                 if m['name'] == t['name'] and (not t.get('formation') or fby[m['formation_id']]['name'] == t['formation'])]
    if not units:
        raise SystemExit('No unit named ' + t['name'])
    for uid, uname, fname in units:
        out.append({'unit_kind': t['kind'], 'unit_id': uid, 'unit_name': uname, 'formation_name': fname if t['kind'] == 'member' else '',
                    'country_iso3': t.get('country', ''), 'place': t['place'],
                    'lat': '' if t.get('lat') is None else '%.4f' % t['lat'], 'lon': '' if t.get('lon') is None else '%.4f' % t['lon'],
                    'coords_text': t.get('coords', ''), 'located_from': t.get('located', ''), 'bibliography_id': b['id'],
                    'pages': t.get('pages', ''), 'confidence': t.get('conf', ''), 'status': 'draft', 'note': t.get('note', '')})
out.sort(key=lambda r: (r['unit_kind'], int(r['unit_id'])))
for i, r in enumerate(out, 1):
    r['id'] = str(i)
write('type_localities.csv', out, COLS)

# review sheet for the team: one row per unit name, with the works and pages
try:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill, Alignment
except ImportError:
    print('openpyxl not installed: review sheet not written')
    sys.exit(0)
cn = {c['iso3']: c['name'] for c in read('countries.csv')}
wb = Workbook()
ws = wb.active
ws.title = 'Type localities'
head = ['Unit', 'Kind', 'Formation', 'Shown for', 'Type locality (as the source gives it)', 'Country of the place', 'Latitude', 'Longitude',
        'Coordinates as written', 'Position from', 'Source', 'Pages', 'Confidence', 'Status', 'Note', 'Reviewer decision', 'Reviewer note']
ws.append(head)
seen = {}
for r in out:
    k = (r['unit_kind'], r['unit_name'], r['formation_name'], r['place'])
    iso = fby[r['unit_id']]['country_iso3'] if r['unit_kind'] == 'formation' else fby[[m for m in mems if m['id'] == r['unit_id']][0]['formation_id']]['country_iso3']
    seen.setdefault(k, (r, set()))[1].add(cn.get(iso, iso))
bid = {b['id']: b for b in bib}
for (kind, name, fname, place), (r, shown) in seen.items():
    ws.append([name, kind, fname, ', '.join(sorted(shown)), place, cn.get(r['country_iso3'], r['country_iso3']),
               float(r['lat']) if r['lat'] else None, float(r['lon']) if r['lon'] else None, r['coords_text'], r['located_from'],
               bid[r['bibliography_id']]['short_citation'], r['pages'], r['confidence'], 'Draft', r['note'], '', ''])
fill = PatternFill('solid', fgColor='1B1F3C')
for c in ws[1]:
    c.font = Font(bold=True, color='FFFFFF')
    c.fill = fill
    c.alignment = Alignment(wrap_text=True, vertical='top')
nopos = PatternFill('solid', fgColor='FCE4D6')
for row in ws.iter_rows(min_row=2):
    for c in row:
        c.alignment = Alignment(wrap_text=True, vertical='top')
    if row[6].value is None:
        for c in row[:15]:
            c.fill = nopos
for col, w in zip('ABCDEFGHIJKLMNOPQ', [24, 10, 20, 18, 40, 14, 10, 10, 22, 24, 30, 10, 11, 9, 36, 16, 30]):
    ws.column_dimensions[col].width = w
ws.freeze_panes = 'A2'
info = wb.create_sheet('Read me')
for l in ['Draft type localities for the Geoscience Arabia stratigraphic columns, found by web search for review.',
          'Each row is one type locality or type section of a unit name, with the work and page it comes from.',
          'Rows shaded orange have a place but no reliable position yet, so the site shows no pin for them.',
          'Latitude and longitude are decimal degrees. "Position from" says whether the work gives the position or how it was placed.',
          'Units not listed have no type locality found yet.',
          'Write your decision (keep, correct, remove) and any correction in the last two columns.']:
    info.append([l])
info.column_dimensions['A'].width = 120
os.makedirs(os.path.join(ROOT, 'i18n'), exist_ok=True)
wb.save(os.path.join(ROOT, 'i18n', 'Type_localities_review.xlsx'))
print('type localities:', len(out), 'rows;', len(seen), 'review rows;', sum(1 for r in out if r['lat']), 'with a position')
