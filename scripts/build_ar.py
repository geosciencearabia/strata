"""Build the Arabic names and terms for the site from the curated lists in i18n/.

Reads i18n/names_core.txt, members.txt, terms.txt, places.txt and notes.txt, builds the full Arabic name of
every unit (تكوين الدمام, مجموعة فاطمة ...), composes the longer notes that are made of known parts, checks
that every value the site shows has an Arabic form, and writes:
  i18n/ar_terms.csv       one row per English value: group, English, Arabic, basis, check, note, source
  web/data/ar.js          window.STRAT_AR = {group: {English: Arabic}}
Usage: python3 -I scripts/build_ar.py <project folder>
"""
import csv, json, os, re, sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
I18N, DATA = os.path.join(ROOT, 'i18n'), os.path.join(ROOT, 'data')
BASIS = {
    'B': 'Arabic spelling as listed in a University of Basrah lecture (un.uobasrah.edu.iq/lectures/1971.pdf)',
    'O': 'Arabic spelling of the dome named in an Oman Daily article on the Huqf (omandaily.om/ampArticle/1197434)',
    'P': 'Arabic spelling of the place the unit is named after',
    'E': 'Common Arabic geological or place name',
    'R': 'Translated',
    'T': 'Transliterated; no published Arabic form found',
    'U': 'Given by Abdullah',
}
BASIS_WORD = {'B': 'published', 'O': 'published', 'P': 'place name', 'E': 'established', 'R': 'translated', 'T': 'transliterated', 'U': 'given by you'}


def read(name, cols):
    out = []
    for line in open(os.path.join(I18N, name), encoding='utf-8'):
        line = line.rstrip('\n')
        if not line.strip() or line.startswith('#'):
            continue
        p = [x.strip() for x in line.split('|')]
        p += [''] * (cols - len(p))
        out.append(p[:cols])
    return out


def rows(f):
    return list(csv.DictReader(open(os.path.join(DATA, f), encoding='utf-8')))


core = {}
for en, ar, b, chk, note in read('names_core.txt', 5):
    core[en] = (ar, b, chk, note)

# full unit names from the core name and the rank word
SUFFIX = [
    (' Volcaniclastic Formation', lambda a: 'تكوين ' + a + ' الفتاتي البركاني'),
    (' Volcanic Group', lambda a: 'مجموعة ' + a + ' البركانية'),
    (' Volcanic Series', lambda a: 'سلسلة ' + a + ' البركانية'),
    (' Volcanics', lambda a: 'بركانيات ' + a),
    (' Basalt', lambda a: 'بازلت ' + a),
    (' Shale Formation', lambda a: 'تكوين طَفل ' + a),
    (' Anhydrite Formation', lambda a: 'تكوين أنهيدريت ' + a),
    (' Dolomite Formation', lambda a: 'تكوين دولوميت ' + a),
    (' Marl Formation', lambda a: 'تكوين مارل ' + a),
    (' Formation', lambda a: 'تكوين ' + a),
    (' Group', lambda a: 'مجموعة ' + a),
    (' Series', lambda a: 'سلسلة ' + a),
    (' Limestone', lambda a: 'حجر ' + a + ' الجيري'),
    (' Sandstone', lambda a: 'حجر ' + a + ' الرملي'),
    (' Beds', lambda a: 'طبقات ' + a),
]
WHOLE = {'Grès de base': ('الحجر الرملي القاعدي', 'R', 'no', 'French name: basal sandstone')}


def unit_ar(name):
    if name in WHOLE:
        return WHOLE[name]
    for suf, mk in SUFFIX:
        if name.endswith(suf):
            stem = name[: -len(suf)]
            letter = ''
            m = re.match(r'^(.*) ([A-Z])$', stem)        # Mulussa D, Mulussa H
            if m and m.group(1) in core:
                stem, letter = m.group(1), ' ' + m.group(2)
            if stem in core:
                ar, b, chk, note = core[stem]
                return (mk(ar) + letter, b, chk, note)
    return None


out, missing = [], []
groups = {}


def put(group, en, ar, b, chk, note=''):
    groups.setdefault(group, {})[en] = ar
    out.append({'group': group, 'english': en, 'arabic': ar, 'basis': BASIS_WORD.get(b, b), 'check': chk, 'note': note, 'source': BASIS.get(b, '')})


F = rows('formations.csv')
by_country = {}
for f in F:
    by_country.setdefault(f['name'], []).append(f['country_iso3'])
for name in sorted(by_country):
    r = unit_ar(name)
    if not r:
        missing.append(('unit', name)); continue
    ar, b, chk, note = r
    put('unit', name, ar, b, chk, '; '.join(x for x in [note, 'Countries: ' + ', '.join(sorted(set(by_country[name])))] if x))

for en, ar, b, chk, note in read('members.txt', 5):
    put('member', en, ar, b, chk, note)

for p in read('terms.txt', 6) + read('places.txt', 6) + read('notes.txt', 6):
    g, en, ar, b, chk, note = p
    if g in ('era', 'period', 'epoch', 'stage'):
        g2 = 'ts'
    else:
        g2 = g
    if g2 == 'ts' and en in groups.get('ts', {}):
        continue
    put(g2 if g2 != 'ts' else 'ts', en, ar, b, chk, note)
    if g in ('era', 'period', 'epoch', 'stage'):
        out[-1]['group'] = g

# notes made of known parts: unconformity lists, placement notes
H = groups.get('hiatus', {})


def hiatus_ar(s):
    parts = s.split('; ')
    if all(p in H for p in parts):
        return '؛ '.join(H[p] for p in parts)
    return None


for h in rows('hiatuses.csv'):
    if h['name'] not in H:
        a = hiatus_ar(h['name'])
        if a: put('hiatus', h['name'], a, 'R', 'no', 'Made of the parts above')
        else: missing.append(('hiatus', h['name']))
NOTE = groups.setdefault('note', {})
for c in rows('contacts.csv'):
    s = c['basis']
    if s in NOTE: continue
    a = hiatus_ar(s)
    if a: put('note', s, a, 'R', 'no', 'Made of the parts above')
    else: missing.append(('contact note', s))
for l in rows('lateral_links.csv'):
    if l['note'] not in NOTE: missing.append(('link note', l['note']))
for h in rows('hiatuses.csv'):
    if h['note'] not in NOTE: missing.append(('hiatus note', h['note']))

REG = groups.get('region', {})
U = groups['unit']


def occ_ar(s):
    m = re.match(r'^Region in source: (.*)$', s)
    if not m: return None
    parts = m.group(1).split('; ')
    if parts[0] not in REG: return None
    res = ['المنطقة في المصدر: ' + REG[parts[0]]]
    for p in parts[1:]:
        m2 = re.match(r'^drawn in (\d+) steps beside overlapping units$', p)
        m3 = re.match(r'^drawn as a lens within (.+)$', p)
        m4 = re.match(r'^pinches out into (.+)$', p)
        if m2: res.append(f'مرسوم على {m2.group(1)} درجات بجوار وحدات متداخلة')
        elif m3 and m3.group(1) in U: res.append('مرسوم عدسةً داخل ' + U[m3.group(1)])
        elif m4 and m4.group(1) in U: res.append('يتلاشى في ' + U[m4.group(1)])
        elif p == 'diachronous contact, slope drawn approximately': res.append('تماس متباين العمر، والميل مرسوم تقريبيًا')
        elif p == 'reaches the overlying unit where the wedge above it has pinched out (the wedge is drawn over it)':
            res.append('يصل إلى الوحدة التي فوقه حيث تلاشى الإسفين الذي يعلوه (الإسفين مرسوم فوقه)')
        else: return None
    return '؛ '.join(res)


for o in rows('unit_occurrences.csv'):
    s = o['basis']
    if s in groups.get('occ', {}): continue
    a = occ_ar(s)
    if a: put('occ', s, a, 'R', 'no', 'Made of the region and fixed wording')
    else: missing.append(('placement note', s))

# everything the site shows must have an Arabic form
need = [('country', [c['name'] for c in rows('countries.csv')]), ('ts', [t['name'] for t in rows('time_scale.csv')]),
        ('lithology', [l['name'] for l in rows('lithologies.csv')]), ('pattern', [l['pattern_description'] for l in rows('lithologies.csv')]),
        ('region', [f['region'] for f in F if f['region']]), ('member', [m['name'] for m in rows('members.csv')]),
        ('area', [s['name'] for s in rows('sub_columns.csv')] + [c['area_name'] for c in rows('column_locations.csv')]),
        ('basis', [s['basis'] for s in rows('sub_columns.csv')] + [c['basis'] for c in rows('column_locations.csv')]),
        ('setting', [m['plate_setting'] for m in rows('megasequences.csv')]), ('start', [m['start_age_text'] for m in rows('megasequences.csv')]),
        ('event', [m['initiating_event'] for m in rows('megasequences.csv')]), ('mfsage', [m['age_text'] for m in rows('mfs.csv')]),
        ('mfsarea', [o['area_label'] for o in rows('mfs_occurrences.csv') if o['area_label']]),
        ('mfspos', [o['position'] for o in rows('mfs_occurrences.csv') if o['position']]), ('rank', [f['rank'] for f in F])]
for g, vals in need:
    for v in sorted(set(vals)):
        if v not in groups.get(g, {}): missing.append((g, v))

if missing:
    for m in missing: print('MISSING', *m)
    sys.exit(1)

with open(os.path.join(I18N, 'ar_terms.csv'), 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, ['group', 'english', 'arabic', 'basis', 'check', 'note', 'source'])
    w.writeheader(); w.writerows(out)
js = 'window.STRAT_AR = ' + json.dumps(groups, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(ROOT, 'web', 'data', 'ar.js'), 'w', encoding='utf-8').write(
    '/* Arabic names and terms for the site, built by scripts/build_ar.py from i18n/. */\n' + js)
print(len(out), 'rows;', ', '.join(f'{g} {len(v)}' for g, v in groups.items()))
print('to check:', sum(1 for r in out if r['check'] == 'yes'))
