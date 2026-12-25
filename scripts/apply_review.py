#!/usr/bin/env python3
"""Apply the December 2026 review to the base tables (run once on the tables of the release before it).

Usage: python3 -I scripts/apply_review.py <data_dir> <scripts/review dir>

Reads the review inputs:
  drop_refs.txt        bibliography ids that are abstracts only (conference abstracts); they and their links are removed
  references.json      works read for the review: those already listed (key -> bibliography id) and the new ones
  units_added.txt      units the book does not give, with the age drawn, rock types and region
  unit_sources_in.csv  what each work says of a unit: name, rank, age, outcrop or subsurface, pages
  subdivisions.txt     named parts of a drawn unit (kept in the members table)
  member_fixes.json, type_locality_fixes.json   ages and places that rested on abstracts or a web page
  gaps.txt             what the works say of the empty intervals
Writes bibliography, sources, formations (+ setting, note), formation_citations, unit_sources, members, type_localities,
hiatuses (+ status, bibliography_id, pages), countries and column_locations. IDs already in use stay the same.
"""
import csv, json, os, re, sys, unicodedata
from collections import defaultdict
from difflib import SequenceMatcher

D, V = sys.argv[1], sys.argv[2]
SRC = 'Sharland2001'


def rd(n, base=None):
    with open(os.path.join(base or D, n), newline='', encoding='utf-8') as fh:
        return list(csv.DictReader(fh))


def wr(n, cols, rows):
    with open(os.path.join(D, n), 'w', newline='', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, cols, extrasaction='ignore')
        w.writeheader()
        w.writerows(rows)


def table(n):
    return [[x.strip() for x in l.split('|')] for l in open(os.path.join(V, n), encoding='utf-8') if l.strip() and l[0] != '#']


def ascii_(s):
    s = s.replace('ı', 'i').replace('Ş', 'S').replace('’', '').replace("'", '')
    return ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))


num = lambda s: float(s) if s not in ('', None) else None
f2 = lambda x: ('%.2f' % x).rstrip('0').rstrip('.') if x is not None else ''

B, S, F = rd('bibliography.csv'), rd('sources.csv'), rd('formations.csv')
FC, M, TL = rd('formation_citations.csv'), rd('members.csv'), rd('type_localities.csv')
C, T, L = rd('countries.csv'), rd('megasequences.csv'), rd('lithologies.csv')
bib = {b['id']: b for b in B}
FCOLS, BCOLS, SCOLS = list(F[0]) + ['setting', 'note'], list(B[0]), list(S[0])

# ---------- references: abstracts out, works read in
drop = {l.split('#')[0].strip() for l in open(os.path.join(V, 'drop_refs.txt')) if l.split('#')[0].strip()}
assert drop <= set(bib), drop - set(bib)
FC = [r for r in FC if r['bibliography_id'] not in drop]
# one paper listed twice: the entry added later gives way to the book's
SAME = {'969': '37'}
drop |= set(SAME)
for rows_, cols_ in ((FC, ['bibliography_id']), (M, ['bibliography_id', 'list_bibliography_id']), (TL, ['bibliography_id'])):
    for r in rows_:
        for c in cols_:
            r[c] = SAME.get(r[c], r[c])
b = bib['292']
b['reference'] = b['reference'].split(' Douban A.F.')[0]
R = json.load(open(os.path.join(V, 'references.json'), encoding='utf-8'))
used = {s['code'] for s in S}
code_of, bid_of = {}, {k: str(v) for k, v in R['existing'].items()}
cit = {s['citation']: s['code'] for s in S}


def new_code(short):
    short = short.replace(' (no date)', '')
    base = re.sub(r'[^A-Za-z0-9]', '', re.sub(r' (\(no date\)|et al\.|and .*?)(?= \()', '', ascii_(short)))
    c, n = base, 97
    while c in used:
        c, n = base + chr(n), n + 1
    used.add(c)
    return c


def publisher(t):
    for k, p in (('GeoArabia', 'Gulf PetroLink, Bahrain'), ('U.S. Geological Survey', 'U.S. Geological Survey'), ('Turkish Journal', 'TÜBİTAK')):
        if k in t:
            return p
    return ''


def source_for(bid):
    """The source code of a bibliography entry; a row is added to sources when it has none."""
    r = bib[bid]
    if r['reference'] in cit:
        return cit[r['reference']]
    c = new_code(r['short_citation'])
    S.append(dict(code=c, citation=r['reference'], publisher=publisher(r['reference']), year=re.sub(r'\D', '', r['pub_year'])[:4], notes=''))
    cit[r['reference']] = c
    return c


nid = max(int(x) for x in bib) + 1
for n in R['new']:
    r = dict(id=str(nid), short_citation=n['short_citation'], authors=n['authors'], pub_year=n['pub_year'] or 'no date', reference=n['reference'],
             doi=n['doi'], list='added', source='', source_page='')
    bib[r['id']] = r
    B.append(r)
    r['source'] = source_for(r['id'])
    bid_of[n['key']] = r['id']
    nid += 1

# ---------- units added
tms_at = lambda a: next((t['code'] for t in T if float(t['top_ma']) <= a <= float(t['base_ma'])), '')
IN = rd('unit_sources_in.csv', V)
by_new = defaultdict(list)
for r in IN:
    if not r['formation_id']:
        by_new[(r['iso'], r['unit'])].append(r)
for f in F:
    f.update(setting='', note='')
fid, nf = {}, max(int(f['id']) for f in F) + 1
main_ref = {}
liths = {l['code'] for l in L}


def quality(m, b0, t0):
    """published: the box is the age its source gives. approximate: the source gives a wider age, or none, and the box was placed
    between the neighbouring units; formations.note explains every box that leaves the age of its source."""
    if m['base_ma'] == '':
        return 'approximate'
    return 'published' if abs(b0 - float(m['base_ma'])) <= 0.1 + 1e-9 and abs(t0 - float(m['top_ma'])) <= 0.1 + 1e-9 else 'approximate'


for u in table('units_added.txt'):
    iso, name, rank, region, base, top, l1, l2 = u[:8]
    flag, note = (u[8:10] + ['', ''])[:2]
    b0, t0 = float(base), float(top)
    assert b0 > t0 and {l1, l2} - {''} <= liths, u
    rows = by_new.get((iso, name))
    assert rows, ('no source', iso, name)
    tol = 2 if b0 <= 248.2 else 5
    # the source whose age holds the age drawn, the narrowest first; then one within the tolerance; then the first that gives an age
    def key(r):
        if r['base_ma'] == '':
            return (3, 0)
        sb, st = float(r['base_ma']), float(r['top_ma'])
        out = max(b0 - sb, st - t0)
        return (0 if out <= 0.1 else 1 if out <= tol else 2, sb - st)
    m = min(rows, key=key)
    main_ref[(iso, name)] = m
    f = dict(id=str(nf), country_iso3=iso, name=name, rank=rank, region=region, base_ma=str(b0), top_ma=str(t0), lith_primary=l1, lith_secondary=l2,
             age_quality=quality(m, b0, t0), tms=tms_at((b0 + t0) / 2), source_pages=m['pages'], source=source_for(bid_of[m['ref']]), rock_type='sedimentary',
             setting='', note=note)
    F.append(f)
    fid[(iso, name)] = f['id']
    nf += 1
    assert note or (m['base_ma'] != '' and b0 <= float(m['base_ma']) + 0.1 + 1e-9 and t0 >= float(m['top_ma']) - 0.1 - 1e-9), ('outside its source, no note', iso, name)
fby = {f['id']: f for f in F}
assert len({(f['country_iso3'], f['name']) for f in F}) == len(F), 'a unit name is used twice in one country'

# ---------- what each work says of each unit
RANKW = r'\s+\b(Formation|Group|Supergroup|Series|Member|Fm)\b.*$'
ROCKW = r'\s+\b(Limestones?|Sandstones?|Beds|Shales?|Marls?|Anhydrite|Dolomites?|Evaporites?|Salt|Volcanics?|Volcaniclastics?|conglomerates?|Conglomerates?|flysch|clastics|carbonates?|Oolitic|Chalk|Phosphorite|Silicified|Chert|Volcanic|marl)\b.*$'


def stem(n):
    n = re.sub(r'\(.*?\)', '', n).strip()
    n = re.sub(r'^(Lower and Upper|Upper|Lower|Middle|Oolitic|Jibal|Jebel|Jabal) ', '', n)
    n = re.sub(ROCKW, '', re.sub(RANKW, '', n, flags=re.I), flags=re.I).strip() or n
    n = ascii_(n).lower().replace('-', ' ')
    return re.sub(r'^(al|el|ar|as|at|ad) (?=\w{4})', '', n).replace(' ', '')


def sound(s):
    """Consonants only, so spellings of one Arabic or Turkish name compare equal."""
    return re.sub(r'(.)\1', r'\1', re.sub(r'[aeiouyh]', '', s).replace('q', 'k').replace('c', 'k').replace('w', 'v'))


def same_name(a, b):
    """True when two names differ only in spelling, a rank word or a rock word. A double name (A/B, A or B) holds each of its parts."""
    b = stem(b)
    for x in [a] + re.split(r'/| or ', a) + (a.split('-') if a.count('-') == 1 else []):
        x = stem(x)
        if x and (x == b or SequenceMatcher(None, x, b).ratio() >= 0.8 or (len(sound(x)) > 1 and sound(x) == sound(b))):
            return True
    return False


def rank_of(n):
    m = re.search(r'\b(Supergroup|Group|Series|Member|Formation)\b', re.sub(r'\(.*?\)', '', n), re.I)
    return m[1].capitalize() if m else ''


def differs(f, r):
    out = []
    b, t = float(f['base_ma']), float(f['top_ma'])
    if r['base_ma'] != '':
        tol = 2 if b <= 248.2 else 5
        if b > float(r['base_ma']) + tol or t < float(r['top_ma']) - tol:
            out.append('age')
    if r['name'] and not same_name(r['name'], f['name']):
        out.append('name')
    a, c = rank_of(r['name']) or (r['rank'] if r['rank'] in ('Group', 'Supergroup', 'Series', 'Member', 'Formation') else ''), f['rank']
    if a and c and a != c and 'Series' not in (a, c):
        out.append('rank')
    return ';'.join(out)


US = []
first = defaultdict(list)
for f in F:
    if f['country_iso3'] and (f['country_iso3'], f['name']) not in fid:
        s = next(x for x in S if x['code'] == f['source'])
        bk = next((b['id'] for b in B if (b['list'] == 'source' if f['source'] == SRC else b['reference'] == s['citation'])), None)
        assert bk, f
        g = f['region'].lower()
        st = ('O' if 'outcrop' in g else '') + ('S' if 'subsurface' in g else '')
        US.append(dict(formation_id=f['id'], bibliography_id=bk, name_in_source=f['name'], rank_in_source=f['rank'], age_text='', base_ma=f['base_ma'],
                       top_ma=f['top_ma'], setting=st, pages=f['source_pages'].replace(';', ', '), drawn='true', differs=''))
for r in IN:
    f = fby[r['formation_id'] or fid[(r['iso'], r['unit'])]]
    US.append(dict(formation_id=f['id'], bibliography_id=bid_of[r['ref']], name_in_source=r['name'], rank_in_source=r['rank'], age_text=r['age_text'],
                   base_ma=f2(num(r['base_ma'])), top_ma=f2(num(r['top_ma'])), setting=r['setting'], pages=r['pages'],
                   drawn='true' if main_ref.get((r['iso'], r['unit'])) is r else 'false', differs=differs(f, r)))
order = {f['id']: i for i, f in enumerate(F)}
year = lambda x: re.sub(r'\D', '', bib[x['bibliography_id']]['pub_year'])[:4] or '9999'
US.sort(key=lambda x: (order[x['formation_id']], x['drawn'] != 'true', year(x), int(x['bibliography_id'])))
for i, r in enumerate(US, 1):
    r['id'] = i
S_of = defaultdict(set)
for r in US:
    S_of[r['formation_id']] |= set(r['setting'])
for f in F:
    f['setting'] = ''.join(c for c in 'OS' if c in S_of[f['id']])

# ---------- works cited for each unit
FC = list({(r['formation_id'], r['bibliography_id']): r for r in reversed(FC)}.values())[::-1]
have = {(r['formation_id'], r['bibliography_id']) for r in FC}
n = max(int(r['id']) for r in FC)
book = next(b['id'] for b in B if b['list'] == 'source')
for r in US:
    k = (r['formation_id'], r['bibliography_id'])
    if k in have or k[1] == book:
        continue
    have.add(k)
    n += 1
    FC.append(dict(id=str(n), formation_id=k[0], bibliography_id=k[1], source=source_for(k[1]), source_page='', basis='Read for this unit; pages in unit_sources'))

# ---------- members: ages that rested on abstracts, and named parts of drawn units
fx = json.load(open(os.path.join(V, 'member_fixes.json'), encoding='utf-8'))
for m in M:
    if m['id'] in fx:
        x = fx[m['id']]
        m.update({k: v for k, v in x.items() if k != 'ref'})
        m['bibliography_id'] = bid_of[x['ref']]
nm = max(int(m['id']) for m in M) + 1
for iso, parent, name, base, top, age, ref, pages, note in ((x + [''] * 9)[:9] for x in table('subdivisions.txt')):
    p = next(f for f in F if f['country_iso3'] == iso and f['name'] == parent)
    assert not any(m['formation_id'] == p['id'] and m['name'] == name for m in M), name
    dated = base != ''
    M.append(dict.fromkeys(M[0], '') | dict(id=str(nm), formation_id=p['id'], name=name, base_ma=base and '%.2f' % float(base), top_ma=top and '%.2f' % float(top),
             age_status='draft' if dated else '', age_text=age, age_confidence='medium' if dated else '', age_hand='first' if dated else '',
             bibliography_id=bid_of[ref] if age else '', age_pages=pages if age else '', age_note=note, list_status='draft', list_bibliography_id=bid_of[ref], list_pages=pages))
    nm += 1
assert not [m for m in M if m['bibliography_id'] in drop or m['list_bibliography_id'] in drop]

# ---------- type localities
fx = json.load(open(os.path.join(V, 'type_locality_fixes.json'), encoding='utf-8'))
for t in TL:
    if t['id'] in fx:
        x = fx[t['id']]
        t.update({k: v for k, v in x.items() if k != 'ref'})
        t['bibliography_id'] = bid_of[x['ref']]
assert not [t for t in TL if t['bibliography_id'] in drop]

# ---------- works no longer used
cited = {r['bibliography_id'] for r in FC} | {r['bibliography_id'] for r in US} | {m['bibliography_id'] for m in M} | {m['list_bibliography_id'] for m in M} | {t['bibliography_id'] for t in TL}
gone = drop | {b['id'] for b in B if b['list'] == 'added' and b['id'] not in cited and b['source'] != 'GeoNames'}
print('removed works:', len(gone), sorted(gone - drop))
gone_src = {bib[i]['source'] for i in gone} - {SRC}
B = [b for b in B if b['id'] not in gone]
S = [s for s in S if s['code'] not in gone_src or s['code'] in {f['source'] for f in F}]

# ---------- empty intervals of each country, with what the works say of them
G = [(a[0], float(a[1]), float(a[2]), *(a[3:] + [''] * 4)[:4]) for a in table('gaps.txt')] if os.path.exists(os.path.join(V, 'gaps.txt')) else []
NAMED = [(92.0, "Middle Turonian unconformity (AP8/AP9 boundary)"), (63.0, 'Base Palaeogene unconformity (AP9/AP10 boundary)'),
         (34.0, 'Late Eocene to Oligocene unconformity (AP10/AP11 boundary)'), (295.0, "'Hercynian' unconformity (AP4/AP5)"),
         (364.0, "Onset of 'Hercynian' uplift (AP3/AP4)"), (445.0, 'Late Ordovician glacial unconformity'),
         (113.0, 'Late Aptian unconformity'), (182.0, 'Early Jurassic unconformity (AP6/AP7)'),
         (149.0, 'Latest Jurassic unconformity (AP7/AP8)'), (255.0, 'Base Khuff unconformity (AP5/AP6)')]
H, unknown = [], []
for c in sorted(C, key=lambda r: int(r['display_order'])):
    iso, merged = c['iso3'], []
    for t, b in sorted((float(f['top_ma']), float(f['base_ma'])) for f in F if f['country_iso3'] == iso):
        if merged and t <= merged[-1][1] + 1e-9:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([t, b])
    iv = [(x[1], y[0], False) for x, y in zip(merged, merged[1:])]
    if merged and merged[0][0] > 0.3:
        iv.append((0.0, merged[0][0], True))
    for top, base, young in iv:
        if base - top < 0.3:
            continue
        names = [] if young else [n for a, n in sorted(NAMED, key=lambda x: x[0]) if top <= a <= base]
        g = next((g for g in G if g[0] == iso and g[1] <= top + 0.05 and g[2] >= base - 0.05), None)
        h = dict(country_iso3=iso, top_ma=f2(top), base_ma=f2(base), kind='unconformity' if names else 'not-compiled' if young else 'gap',
                 name='; '.join(names) if names else 'Younger units not compiled' if young else 'Gap in compiled record', tms='AP11' if young else tms_at((top + base) / 2),
                 note='No work read says what this interval holds', status='', bibliography_id='', pages='')
        if g:
            h.update(status=g[3], bibliography_id=bid_of[g[4]] if g[4] else '', pages=g[5], note=g[6] or h['note'])
        elif not names:
            h['status'] = 'not known'
            unknown.append((iso, h['top_ma'], h['base_ma'], h['kind']))
        H.append(h)
for i, h in enumerate(H, 1):
    h['id'] = i
print('intervals with no unit:', len(H), '; not settled:', len(unknown))
for u in unknown:
    print('  ', *u)

for c in C:
    if c['iso3'] == 'BHR':
        c['covered_by_source'] = 'yes'
CL = rd('column_locations.csv')
for r in CL:
    if r['iso3'] == 'BHR':
        ring = [[50.44, 26.24], [50.60, 26.29], [50.67, 26.25], [50.63, 25.95], [50.57, 25.79], [50.46, 25.97]]
        r.update(area_name='Bahrain Island', basis='The island and its oil field, from the works listed with each unit',
                 **{next(k for k in r if k.startswith('wkt')): 'MULTIPOLYGON(((' + ','.join('%g %g' % tuple(p) for p in ring + ring[:1]) + ')))'})
wr('column_locations.csv', list(CL[0]), CL)

wr('bibliography.csv', BCOLS, B)
wr('sources.csv', SCOLS, S)
wr('formations.csv', FCOLS, F)
wr('formation_citations.csv', list(FC[0]), FC)
wr('unit_sources.csv', ['id', 'formation_id', 'bibliography_id', 'name_in_source', 'rank_in_source', 'age_text', 'base_ma', 'top_ma', 'setting', 'pages', 'drawn', 'differs'], US)
wr('members.csv', list(M[0]), M)
wr('type_localities.csv', list(TL[0]), TL)
wr('countries.csv', list(C[0]), C)
wr('hiatuses.csv', ['id', 'country_iso3', 'top_ma', 'base_ma', 'kind', 'name', 'tms', 'note', 'status', 'bibliography_id', 'pages'], H)
dif = {r['formation_id'] for r in US if r['differs']}
st = defaultdict(int)
for f in F:
    st[f['setting'] or 'not known'] += 1
print(json.dumps(dict(units=len(F), added=len(fid), works=len(B), citations=len(FC), unit_sources=len(US), settings=st, units_where_sources_differ=len(dif),
                      by_age=len({r['formation_id'] for r in US if 'age' in r['differs']}), by_name=len({r['formation_id'] for r in US if 'name' in r['differs']}),
                      by_rank=len({r['formation_id'] for r in US if 'rank' in r['differs']}), members=len(M),
                      one_source=len([f for f in F if sum(1 for r in US if r['formation_id'] == f['id']) == 1]))))
