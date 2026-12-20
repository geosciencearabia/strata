"""Write the Arabic terms sheet (xlsx) for review from i18n/ar_terms.csv.
Usage: python3 -I scripts/make_terms_sheet.py <project folder> <output.xlsx>"""
import csv, os, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter

ROOT, OUT = sys.argv[1], sys.argv[2]
rows = list(csv.DictReader(open(os.path.join(ROOT, 'i18n', 'ar_terms.csv'), encoding='utf-8')))
TABS = [
    ('Formation names', ['unit'], 'Every unit name as shown in Arabic. The chart drops the word تكوين to save room, the popup keeps the English name.'),
    ('Members', ['member'], 'Members and other named parts listed in the popups.'),
    ('Time scale', ['era', 'period', 'epoch', 'stage'], 'Era, period, epoch and stage names on the time scale.'),
    ('Rocks and terms', ['lithology', 'pattern', 'term', 'rank', 'kind', 'ctype', 'relation', 'setting'], 'Lithologies, legend terms, contact types and general geological words.'),
    ('Countries and areas', ['country', 'area', 'region', 'basis', 'mfsarea', 'mfspos'], 'Countries, column areas, regions and the area descriptions in the popups and on the map.'),
    ('Megasequences and MFS', ['start', 'event', 'mfsage'], 'Megasequence start ages and events, and the MFS ages in words.'),
    ('Notes', ['hiatus', 'note', 'occ'], 'Unconformity names, contact and lateral notes, and placement notes. Unit names inside follow the names tab.'),
]
GROUP = {'unit': 'Formation name', 'member': 'Member', 'era': 'Era', 'period': 'Period', 'epoch': 'Epoch', 'stage': 'Stage', 'lithology': 'Lithology',
         'pattern': 'Pattern', 'term': 'Term', 'rank': 'Rank', 'kind': 'Gap type', 'ctype': 'Contact type', 'relation': 'Lateral relation', 'setting': 'Plate setting',
         'country': 'Country', 'area': 'Column area', 'region': 'Region', 'basis': 'Area description', 'mfsarea': 'MFS area label', 'mfspos': 'MFS position',
         'start': 'Megasequence start', 'event': 'Initiating event', 'mfsage': 'MFS age', 'hiatus': 'Unconformity or gap', 'note': 'Note', 'occ': 'Placement note'}
NAVY, ORANGE = '1B1F3C', 'F1A93B'
thin = Side(style='thin', color='DCDAD3')
wb = Workbook()
ws = wb.active
ws.title = 'Read me'
ws.sheet_view.showGridLines = False
lines = [
    ('Arabic terms for the Arabian Plate stratigraphic columns site', True),
    ('', False),
    ('Each tab lists the English value, the Arabic I propose, how the Arabic was found, and whether it needs your check.', False),
    ('Rows to check are shaded orange: they are transliterations or translations with no published Arabic form I could find.', False),
    ('Write any change in the column "Your correction". Leave it empty where the Arabic is right.', False),
    ('', False),
    ('Basis', True),
    ('published: the Arabic spelling appears in the source named in the Source column.', False),
    ('place name: the unit is named after a place, written as the place is written in Arabic.', False),
    ('established: common Arabic geological term or place name.', False),
    ('translated: an English term or note put into Arabic.', False),
    ('transliterated: a foreign name written in Arabic letters by sound (Persian, Turkish, Kurdish, French and others).', False),
    ('given by you: a term you gave me, such as the brand name علوم الأرض العربية.', False),
    ('', False),
    ('Kept as they are on the Arabic site: references, DOIs, Ma numbers (with م.س for Ma), MFS and megasequence codes (K70, AP8), and letters in names such as عرب D.', False),
    ('Formation names read تكوين … on the Data page and in popups; on the chart the word تكوين is dropped to save room, as "Formation" is in English.', False),
]
for i, (t, b) in enumerate(lines, 1):
    c = ws.cell(row=i, column=1, value=t)
    c.font = Font(bold=b, size=14 if i == 1 else 11, color=NAVY)
ws.cell(row=len(lines) + 2, column=1, value='Counts').font = Font(bold=True, color=NAVY)
r0 = len(lines) + 3
for j, (name, gs, _) in enumerate(TABS):
    sel = [r for r in rows if r['group'] in gs]
    ws.cell(row=r0 + j, column=1, value=f'{name}: {len(sel)} rows, {sum(r["check"] == "yes" for r in sel)} to check')
ws.cell(row=r0 + len(TABS), column=1, value=f'All: {len(rows)} rows, {sum(r["check"] == "yes" for r in rows)} to check').font = Font(bold=True)
ws.column_dimensions['A'].width = 130

fill_chk = PatternFill('solid', fgColor='FCE9C8')
head = PatternFill('solid', fgColor=NAVY)
for name, gs, desc in TABS:
    sh = wb.create_sheet(name)
    sh.sheet_view.showGridLines = False
    sh.cell(row=1, column=1, value=desc).font = Font(italic=True, color='50556A')
    cols = ['Kind', 'English', 'Arabic', 'Basis', 'Please check', 'Your correction', 'Note', 'Source']
    widths = [18, 44, 44, 15, 12, 30, 50, 60]
    for k, (h, w) in enumerate(zip(cols, widths), 1):
        c = sh.cell(row=2, column=k, value=h)
        c.font = Font(bold=True, color='FFFFFF'); c.fill = head
        c.alignment = Alignment(horizontal='right' if h in ('Arabic', 'Your correction') else 'left', vertical='center')
        sh.column_dimensions[get_column_letter(k)].width = w
    sel = [r for r in rows if r['group'] in gs]
    for i, r in enumerate(sel, 3):
        vals = [GROUP.get(r['group'], r['group']), r['english'], r['arabic'], r['basis'], r['check'], '', r['note'], r['source']]
        for k, v in enumerate(vals, 1):
            c = sh.cell(row=i, column=k, value=v)
            c.border = Border(bottom=thin)
            c.alignment = Alignment(vertical='top', wrap_text=k in (2, 3, 7, 8),
                                    horizontal='right' if k in (3, 6) else 'left', readingOrder=2 if k in (3, 6) else 0)
            if k == 3: c.font = Font(size=12)
            if r['check'] == 'yes': c.fill = fill_chk
    sh.freeze_panes = 'C3'
    sh.auto_filter.ref = f'A2:H{len(sel) + 2}'
wb.save(OUT)
print('saved', OUT)
