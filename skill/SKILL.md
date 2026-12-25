---
name: geoscience-arabia-strat
description: Maintain the Geoscience Arabia Arabian Plate stratigraphic columns platform. Use when adding or correcting formations, ages, lithologies, maximum flooding surfaces, column areas, sub-columns or lateral contacts, adding data from a new reference, changing the column chart, its map, toolbar, display options, edit mode or exports, rebuilding and republishing the prototype, or moving the front end from the bundled data file to the PostgreSQL/PostGIS API.
---

# Geoscience Arabia stratigraphic columns platform

## Where things live

All project files are under `/mnt/project-files/geoscience-arabia-strat/`:

- `data/` CSV tables, one per database table. These are the master copy of the data.
  `country_areas.csv` (Natural Earth outlines as WKT), `column_locations.csv` and `sub_columns.csv` (approximate
  areas as WKT) feed the geometry columns.
- `sql/schema.sql` creates the PostgreSQL + PostGIS schema `strat`; `sql/load.sql` loads the CSVs with `\copy`
  (it expects `data/` beside `sql/`), turns WKT into geometry and resets the identity sequences;
  `sql/test.sql` runs the checks listed under "Test the database".
- `web/` the static site (plain HTML, CSS and JavaScript, no build step):
  `index.html` (Columns, Data and Sources, routed by `#columns`, `#data`, `#sources`; no hash or an unknown one opens Columns; there is no Home page),
  `css/site.css`, `js/icons.js` (Lucide icons, inlined), `js/datasource.js`, `js/patterns.js`, `js/chart.js`,
  `js/map.js`, `js/export.js`, `js/app.js`, `js/i18n.js`, `data/strat.js`, `data/geo.js` and `data/ar.js` (generated), `assets/logo.svg`,
  `vendor/` (jsPDF 2.5.1 and svg2pdf.js 2.2.3, MIT; licence files for Lucide (ISC) and the Natural Earth outlines).
- `scripts/`:
  - `apply_review.py` applies the December 2026 review inputs in `scripts/review/` (abstract-only works out, units, sources, settings and
    gaps in) to the base tables; run it once on the tables of the release before, then `build_columns.py`.
  - `build_data.py` extracts and validates units, MFS, megasequences and hiatuses from the source text,
    reading the curated unit list `formations_src.txt`, then appends units from other works listed in
    `formations_added.txt` (today the Saudi Red Sea areas). Hiatuses come from the book's units only.
  - `formations_added.txt` (one unit per line, 12 `|` fields: name, rank, base Ma, top Ma, lith1, lith2, region,
    members, source code, reference keys, MFS ties as `code=status`, basis) and `refs_added.json` (each added work
    with short citation, full reference and a DOI checked in Crossref; `existing: true` reuses a book bibliography
    row; plus base unconformities for added units). Added units take ids after the book's units, with
    `age_quality = published`, their own `source` and their own references.
  - `subcolumns.json` names the areas each country is split into (from the regions the book names), their
    approximate outlines, and which region text of a unit maps to which sub-columns.
  - `contacts_src.json` holds the curated lateral relations from the book: which units pass laterally into or are
    equivalent to which, the contact shape, sloping tops or bases, lenses and pinch-outs, each with its page.
  - `build_columns.py` turns the units, `subcolumns.json` and `contacts_src.json` into `sub_columns`,
    `unit_occurrences`, `contacts`, `lateral_links` and an empty `change_history`, and writes `columns_report.json`.
  - `column_areas.json` (country-level column areas) and `make_geo.js` (outlines and areas to CSV and `web/data/geo.js`).
  - `build_refs.py` reads the book's bibliography (Referenced and Other relevant) into `bibliography`, with a short
    citation per work, and links each unit to the works cited for it in the text into `formation_citations`.
    It writes every citation as Author (year), Author and Author (year) or Author et al. (year), and full
    references as Authors (year). Title..., and takes DOIs from `dois.csv` (keyed by the full reference).
  - `dois.csv` holds DOIs found in Crossref, accepted only where journal, volume, first page, year and first
    author all match. Works with no DOI stay unlinked; never guess a DOI.
  - `make_bundle.py` packs the CSVs into `web/data/strat.js`.
  - `build_ar.py` and `make_terms_sheet.py` build the Arabic names (`web/data/ar.js`) and the terms sheet (see Arabic version).
- The published prototype is a private claude.ai artifact, slug `36ac110a-c460-4875-b60c-05e056bc500f`.
  Always republish to this slug so the link stays the same.

## Data model

Ages are in Ma on the Gradstein and Ogg (1996) scale used by Sharland et al. (2001) (`time_scale.scale = GO1996`).
A top age is the younger age and is always smaller than the base age. Every row that holds a value carries
`source` (a code in `sources`) and `source_pages`; anything drawn from an inferred shape is marked `approximate`.

| Table | Key | Holds |
|---|---|---|
| sources | code | Citation of each reference: `Sharland2001` and the works used for the Red Sea areas (`HughesJohnson2005`, `Hughes1999`, `Fedorik2023`, `Coleman1983`). |
| bibliography | id | Every work listed in the book's bibliography plus the book itself: `short_citation` (Author (year), A and B (year), A et al. (year)), `authors`, `pub_year`, full `reference`, `doi` (NULL when none found), `list` (source, cited, other relevant, added), `source_page`. |
| formation_citations | id | Unit to work links found in the book's text: `formation_id`, `bibliography_id`, `source_page`, `basis`. Unique per pair. |
| countries | iso3 | Name, `display_order`, centroid, `covered_by_source`, `area` MultiPolygon from Natural Earth. |
| column_locations | iso3 | The area a whole country column represents, `approximate`, `area` MultiPolygon. |
| sub_columns | id | Named areas inside a country column: `iso3`, `sub_order` (left to right), `code`, `name`, `basis`, `approximate`, `area` MultiPolygon. A country the book does not split has one row. |
| time_scale | id | Eras, periods, epochs and stages (`rank`) with base/top Ma and ICS colours. |
| lithologies | code | LST DOL SST SLT SH MRL CHK ANH HAL CGL CHT DMT PHS VOL MET: name, soft `colour`, pattern, `flat_colour` (distinct per rock type). |
| megasequences | code | AP1 to AP11 with setting, ages, initiating event, page. |
| mfs | code | 63 MFS codes (Pc10 to Ng40): TMS, age, preservation 1 to 3, page. |
| formations | id | Unit per country: name, rank, region text, base/top Ma, lithologies, `age_quality`, TMS, pages, source, `rock_type` (sedimentary today; hard rocks planned). |
| type_localities | id | Draft type localities (since 2026-12-21): `unit_kind` (formation, member), `unit_id`, `unit_name`, `formation_name` (members), `country_iso3` of the place, `place` as the source gives it, `lat`, `lon` (empty when no reliable position, then no pin), `coords_text` (as written), `located_from` (`source`, or the GeoNames place used), `bibliography_id`, `pages`, `confidence`, `status` (`draft`), `note`. One row per unit; a name in several countries gets the same place in each. |
| members | id | Members listed under a formation. Draft ages where found (since 2026-12-20): `base_ma`, `top_ma` (the source's age on GO1996, not clipped), `age_status` (`draft` until reviewed), `age_text`, `age_confidence` (high, medium, low), `age_hand` (first, second), `bibliography_id`, `age_pages`, `age_via`, `age_note`. Members added after the book (since 2026-12-21): `list_status` (`draft`), `list_bibliography_id`, `list_pages` (the work that lists them). |
| unit_occurrences | id | Where a formation is drawn: `country_iso3`, `sub_column_id`, `piece`, the four corners as x (0 to 1 across the sub-column: `x_tl x_tr x_bl x_br`) and age (`top_left_ma top_right_ma base_left_ma base_right_ma`), lithologies, `draw_order`, `approximate`, `basis`, `is_preferred`. A unit across several sub-columns has one row per sub-column. Only one preferred row per formation and sub-column (unique index). |
| contacts | id | Edge shape of an occurrence: `side` (top, base, left, right), `type` (straight, zigzag, curved, pinch-out, unconformity), `points` as JSON [[x, age], …], `teeth`, `amplitude`, `neighbour_occurrence_id`, `approximate`, `basis`; `geom` LineString built by trigger in a chart space (x = sub-column position, y = Ma). |
| lateral_links | id | Book relations between units: `relation` (equivalent-to, passes-laterally-into, pinches-out-into, progrades-over, diachronous-contact), `contact_type`, pages, note. |
| change_history | id | Append-only audit: `changed_at`, `editor`, `table_name`, `row_id`, `column_name` (`*` for a whole row), `old_value`, `new_value`, `reason`, `source`. UPDATE, DELETE and TRUNCATE are refused by trigger. |
| mfs_occurrences | id | MFS by country and formation, status present/uncertain/absent, page. |
| hiatuses | id | Gaps per country: `unconformity`, `gap` (no unit compiled), `not-compiled`. `status` says what the works read show: `gap` (confirmed), `no break`, `unnamed` (rocks with no formation name), `not known`; with `bibliography_id`, `pages` and `note`. |
| unit_sources | id | What each work says of a unit: `name_in_source`, `rank_in_source`, `age_text`, `base_ma top_ma`, `setting` (O, S, OS), `pages`; `drawn` marks the work the chart follows, `differs` lists age, name or rank where it differs from the chart (age: the chart's range runs more than 2 Myr, 5 Myr in the Palaeozoic and older, outside the work's). |
| wells, well_tops | id | Empty, for later well-based columns (PostGIS Point). |

Database functions: `audit_row()` writes `change_history` on every insert, update and delete of
`unit_occurrences` and `contacts`, taking the editor and reason from the session settings `strat.editor` and
`strat.reason` (set them with `SET strat.editor = '…'` before editing). `undo_change(id)` reverses one change,
including a deleted row; `rollback_to(timestamptz)` reverses every change after a time and returns the count;
`row_as_of(table, id, timestamptz)` rebuilds a row as it stood. Views: `v_column_units`, `v_mfs_by_country`,
`v_occurrences` (preferred occurrences with sub-column and unit names), `v_formation_citations` (short citations per unit, by year).

Column order, left to right after the time scale: Jordan, Syria, Iraq, Iran, Oman, Yemen, UAE, Qatar, Bahrain,
Saudi Arabia, Kuwait, Lebanon, Turkey. Bahrain's units come from works other than the book. A new country gets the next `display_order`, a `column_locations` row and at least
one `sub_columns` row.

`age_quality`: `bracketed` (two or more MFS inside), `one-mfs`, `estimated`, `uncertain` (drawn dashed with "?"),
`published` (units from other works, drawn at the age the source gives: stage ages moved to GO1996 by stage boundaries,
radiometric ages as published), `approximate` (units from other works whose source gives a wider age or none: the box is placed
between its neighbours, finely dashed; set by `apply_review.py`, which compares the box with the drawn row of `unit_sources`
to 0.1 Myr and stops if a box leaves its source's age without a note). Never call an approximate figure the source's own.

Saudi Arabia has five areas, left to right: NW Red Sea (Midyan to Yanbu), SW Red Sea (Jizan and the Tihama),
North, Central, Eastern Province. The two Red Sea areas are marked `added` in `subcolumns.json`, take ids after the
book's sub-columns, and have approximate outlines. Occurrences and contacts of added units are numbered after the
book's, so existing ids never move.

## Validation rules (run before every rebuild)

1. Top age < base age on every formation, megasequence, time-scale row, hiatus, and on both sides of every occurrence.
2. Every linked MFS with status `present` lies inside its formation's age range (a database trigger enforces this too).
3. Every lithology code, `country_iso3`, `tms`, `source`, sub-column and neighbour occurrence exists.
4. No two units in one country with the same name and region.
5. Ids stay stable: never renumber existing rows; new rows take the next free id. After a rebuild, compare with the
   previous CSVs and check that no existing id changed.
6. Hiatuses are regenerated from coverage, not edited by hand.
7. Every country has one `column_locations` row and one or more `sub_columns` rows; areas stay `approximate`
   unless a source gives an outline.
8. Contact x values lie between 0 and 1 and their ages inside the occurrence; every contact has a LineString.
9. Lateral contacts are only added where the source states the relation; the page goes in `source_pages` and the
   shape is marked `approximate`. Where the source gives no lateral relation, units meet in straight lines.

## Build

Run from the project folder:

1. `python3 -I scripts/build_data.py <book text> scripts/formations_src.txt data` (stops on any rule break,
   writes `build_report.json`).
2. `python3 -I scripts/build_columns.py data scripts/subcolumns.json scripts/contacts_src.json`
   (writes the sub-column, occurrence, contact, link and history tables and `columns_report.json` with coverage counts).
3. `node scripts/make_geo.js <countries-50m.json> <topojson-client.js> scripts/column_areas.json data web/data scripts/subcolumns.json`
   when outlines or areas change (world-atlas 2.0.2 and topojson-client 3.1.0, fetched with `npm pack`).
4. `python3 -I scripts/build_refs.py <book text> data` (bibliography and unit citations).
5. `python3 -I scripts/build_member_ages.py data` (draft member ages, their works in `bibliography` and `sources`,
   and the review sheet `i18n/Member_ages_review.xlsx`). Run it after steps 1 and 4, which rewrite those tables.
6. `python3 -I scripts/build_type_localities.py .` (draft type localities from `scripts/type_localities.jsonl` and
   `scripts/refs_tl.json` into `data/type_localities.csv`, new works into `bibliography` and `sources` once, and the
   review sheet `i18n/Type_localities_review.xlsx`). Safe to run again; run it after step 5.
7. `python3 -I scripts/make_bundle.py data web/data/strat.js`, then `cp data/*.csv web/data/`.

## Test the database

In a scratch PostgreSQL 16 with PostGIS, copy `sql/` and `data/` side by side, then run `schema.sql`, `load.sql`
and `test.sql` with `psql -v ON_ERROR_STOP=1`. `test.sql` checks: row counts against the CSVs; every sub-column
area valid and mostly inside its country; every contact has a line, the right country and x in range; that an
edit writes `change_history` with editor and reason; that UPDATE and DELETE on `change_history` are refused;
`row_as_of` and `rollback_to`; `undo_change` for an edit and for a delete; that a second source can be added as a
non-preferred occurrence while a second preferred row is refused; that `v_occurrences` returns the preferred rows; and that every added unit has references and a rock type.
Exactly three ERROR lines are expected (two append-only refusals and the second preferred row).

## Adding data from a new reference

1. Read the new reference and extract facts only: unit names, country and area, ages or stages, lithology,
   lateral relations, MFS codes, and page numbers. Never copy figures, tables or prose.
2. Compare with the current CSVs and write a short list of differences: new units, changed ages, changed
   lithology, new or moved MFS links, new areas or lateral contacts, conflicts with Sharland et al. (2001).
3. Show the list to the user and wait for their decision on each difference. Change nothing before that.
4. Apply only the accepted changes: add a row to `sources`, put the new source code on each changed or added row,
   and add a second-source occurrence as a non-preferred row when the user wants both kept. In the database,
   set `strat.editor` and `strat.reason` so the history records who and why.
5. Run the validation rules, rebuild, test, check the chart, and republish.

## Rebuild and republish

Check the site in a headless browser before publishing (Playwright with the @sparticuz/chromium binary works
when the normal browser download is blocked): open `web/index.html` at 1440 × 900 and 390 × 844, check for console
errors, screenshot Columns (the opening page) and Sources, toggle one MFS and all MFS, switch flat colour and pattern, click a
sub-column header and check the map highlight, try edit mode if it is on (drag a corner, change a contact, undo, export),
and save each export (SVG, PNG, PDF at single, double and full-page size). Also open a country's area menu and hide
areas, open a share link, change each setting and Reset, search for a formation and pick it, and check that the
feedback and "+" forms build the right issue URL. If no browser can be installed, say so.

Then publish the files in `web/` with `mcp__claude-artifacts__publish_files` to slug
`36ac110a-c460-4875-b60c-05e056bc500f` (get the live version first with `get_artifact`, call `list_files`, and pass
the version as `base_version`). Keep the `downloads` capability declared, because the export buttons use it.

## The Columns view

- One scroll container holds a CSS grid: the time-scale headings and the country headings stay fixed at the top,
  the time scale stays fixed at the left, and the columns scroll under them.
- Time-scale columns: Era, Period, Epoch, Age (stage), Ma, APM (AP1 to AP11), MFS codes. Era, period and epoch
  names are in capitals in plain cells; Ma labels show only at era, period and epoch boundaries, with stage ages
  added when fewer than three show in view.
- Two-level header: the country on top, its named areas (sub-columns) below, all sub-columns the same width.
  When a sub-column is too narrow for its name, the lower row stays thin with no labels. Clicking an area name
  opens the map with that area highlighted. A tap anywhere on the country heading (or its small arrow, shown where the
  column is wide enough) opens the country menu (since 2026-12-21, Abdullah's ask): "Show on map" (opens the Map at
  that country), then, for a country with several areas, a tick per area with "All" (الجميع) on the left and an orange
  OK on the right (mirrored in Arabic). Ticks apply only on OK; All ticks every area; a tap outside closes the menu with
  no change; OK is off while nothing is ticked. The arrow is marked orange while some areas are hidden. The Countries
  panel has the same choice. Hidden areas are left out of the chart and exports.
- A second rock type is drawn as diagonal stripes across the main one (`StratPatterns.mix`); files use plain shapes so no seams show.
  The letters O and S beside a name are its `setting`, the ≠ sign means the works differ. The filter icon fades units outside the
  chosen setting (`disp.setting`, `f=` in links). With members on, a unit with dated members shows only them; the rest is light grey.
- Units are polygons from the four corners of each occurrence and fill their sub-column. Contacts are drawn on
  the edge they belong to: zigzag as teeth, curved as a bulge, pinch-out as a wedge, unconformity as a low wavy line
  (about 0.45 of the contact amplitude, capped so it never looks like a zigzag). Edges without a contact row are straight. Shared edges inside one unit are not stroked.
- Unit names are plain text without "Fm" and without boxes, horizontal or rotated, shown when they fit.
- Gaps stay white. A named unconformity is a wavy line; a not-compiled interval shows grey text.
- MFS lines are hidden by default. Clicking a code in the MFS column toggles its line; the waves icon in the
  toolbar toggles every line.
- Lithology display: flat colour by default (one clearly different colour per rock type); the Flat colour / Pattern
  control in the Legend panel switches to soft colour with a pattern. Patterns are the same symbols drawn
  at twice their base size and spacing (`K = 2` in `patterns.js`) with the line weight unchanged; never make them bolder. The choice is kept between
  visits and the exports follow it.
- Zoom changes the pixels per Ma and redraws, keeping the age under the pointer in place: slider, zoom buttons,
  Ctrl or Cmd and the wheel, pinch. Clicking a time-scale cell or megasequence fits it to the screen.
- Panels (drawers) open over the right side of the chart on desktop and from the bottom on phones. They never
  resize or redraw the chart, because the chart redraws only when its scroll area changes size.
- Popups use one card layout: a header with a colour chip, the name and the country and area; an age band
  (Ma and stages); short labelled rows (lithology with chips, megasequence and MFS as pills, members, contacts,
  age basis, references: Sharland et al. (2001) first with its pages, as "Sharland et al. (2001, p. 103, 295)",
  then the works cited for the unit by year, at most eight more then "and N more", each linked to
  https://doi.org/ where a DOI is known). MFS and megasequence popups show the same reference with pages.
  There is no separate source line. Units from other works (the Red Sea areas) list only their own references.
  Popups and toolbar labels appear above the pointer, below only where there is no room above.
- Data page (since 2026-12-20): tables are picked from icon buttons with row counts in three groups (Units, Places,
  Drawing; `group` and `icon` on each entry of `mkTabs`); age cells carry the stage colour (`ageColour`), headings carry
  small country, age and source icons, a formation row opens it on the columns, and there is no CSV download.
- Sources page: after the intro, each section is a folded `<details class="fold">` with a > marker; the Bibliography and
  its three lists fold too, and the Bibliography link opens it. No Editing section while the editor is off.
- Phones (width 760 px or less, since 2026-12-20): the toolbar shows Countries, Find a formation, MFS lines, the outcrop or
  subsurface filter, Legend and the Settings gear alone (`#more` menu with Show members, Age range, Compare, Map, Show all, Share, Export, Display). Zoom on phones is two-finger
  pinch, which stretches the drawn chart while the fingers move and draws it again at the new scale when they lift
  (no zoom buttons, Abdullah's ask).
  The age strip shows Ma, AP and MFS; the `.agex` button sits in the Ma heading above "Ma" (`headMin` keeps room
  for it) and opens Era, Period, Epoch and Stage, and the
  choice is kept in localStorage `ga-strat-ageOpen`. Desktop, tablet and exports keep the full set.
- Units, members, gaps and flooding surfaces open their popup on click only (since 2026-12-20, Abdullah's ask); the
  mouse over them draws an outline. Time scale, megasequence and header popups still open on the mouse.
- Popup layout (since 2026-12-21, Abdullah's GO). Every pinned popup has a round close button with a red X at the top
  right (left in Arabic), styled like the footer buttons; the feedback form keeps it. Formation popup, top to bottom:
  header (colour square, name, country, and the area only where the country has several areas; type locality pin
  beside the close button where one is known); age band (Ma and stage, and for a sloping unit a second short line
  "Top a to b, base c to d Ma, left to right"); Lithology; Upper contact and Lower contact (`neighbour()` in
  `js/app.js`: the unit whose base or top meets the middle of this unit's edge in the same area, or a country hiatus
  starting there when no unit meets it, shown as "Unconformity (hiatus N Myr)"; how they meet from the contact on that
  edge: conformable, unconformable, interfingering, gradational); Members (name and age, oldest at the bottom, no
  Draft marks); Sequence stratigraphy (megasequence pill outlined, then MFS pills oldest first); Age basis;
  References. Member popup: header (colour square, name, formation); age band (or "Age not known"); Upper and Lower
  contact (the member above or below in the order the source lists them, oldest first; the top and bottom members take
  the formation's contacts); Age basis (the source's words); References (work with page); Note only where there is
  one. Confidence, first- or second-hand, Taken from and status stay in the review sheet only.
- Type locality pin: opens the Map with the place pinned (red pin and name) and a caption with the unit, the place,
  "Draft location, under review" and the source; with several places the pin opens a short list first. Opening the
  Map any other way drops the pin.
- Share button in the popup footer: Copy link (the page link that opens the unit with its popup; a member's link opens
  its formation) and Save as card (`cardSvg()`: the popup's content on a white card, 1080 px wide at 2x, logo and
  Geoscience Arabia at the top, the site address geosciencearabia.com/strata at the bottom, the UNDER REVIEW mark from
  `StratExport.underReview`, in the language in use, Latin runs isolated in Arabic so ages and references read right).
- Formation, MFS and megasequence popups end in a footer with a feedback button, a round "+" and the share button. Feedback opens a short form (feedback, name, email); "+" adds type (Age, Lithology, Reference,
  Correction) and DOI or citation. Both send to the Google Sheet as described under "Feedback form" below;
  submissions are reviewed and then entered through the update rules above.
- The Sources page is short and to the point and ends with the full Bibliography (Referenced and Other
  relevant, alphabetical), each with its DOI link where known. Credit is Sharland et al. (2001) and the works it cites.
- A slim footer shows on every page: "© Geoscience Arabia" on the left; on the right info@geosciencearabia.com (mailto link)
  and geosciencearabia.com (link to https://geosciencearabia.com; Abdullah's correction, 2026-12-21). On Columns it is fixed at the
  bottom on desktop (`--footH`) and hidden on phones. On Data and Sources the body is a flex column at least the
  window height, so the footer sits at the bottom on tall screens. Data and outline credits stay on the Sources page.
- The footer also shows the view count (`#views`, eye icon, "12,480 views" / "١٢٬٤٨٠ مشاهدة"), read from the same Apps
  Script web app as the forms: `?a=view` once per visit (sessionStorage `ga-strat-viewed`), `?a=count` after that.
  The script keeps the total in row 2 of the sheet's "Views" tab and one row per day below it (made on first use).
  If the script can't be reached the count stays hidden.
- Keep all page text to the point; no repeated explanations.
- Columns opens on the whole chart: all 13 countries and their areas over the full age range, fitted to the
  screen width and height. Column width follows the zoom: at full zoom-out the columns fit the width, and they
  widen as you zoom in, up to the normal width (`subMin`), keeping the middle columns in place (`fitSpec` and
  `keepX` in `js/app.js`). The user's last view is kept in localStorage `ga-strat-view3`; Show all returns to the
  whole chart.
- Two kinds of controls. Since 2026-12-20 (Abdullah: "add more in desktop as well", "reduce the icons when needed")
  the desktop toolbar keeps the everyday tools: Countries and areas, Find a formation, zoom out, slider, zoom in, Show all,
  MFS lines, the outcrop or subsurface filter, Legend, and a gear with the word Settings (far end, `#more` menu opening
  below it; since 2026-12-25 in place of the three dots, Abdullah's ask) holding, with icon and name, Show members,
  Age range, Compare countries, Map, Share this view, Export and Display (buttons stay in the DOM with class
  `inmore`). `fitBar()` in `js/app.js` moves Show all, then the zoom tools, into the Settings menu (class `over`) when the bar has
  no room, so icons never crowd or wrap. Show members (`disp.members`, off by default, `mem=1` in share links, kept
  in `ga-strat-display`, followed by exports, also a pill in Settings > Display > Columns) draws the members with draft ages.
  Display (called Settings until 2026-12-25) holds fixed choices, kept in localStorage
  `ga-strat-display`: rock type (Sedimentary; Hard rocks shown as coming later), time-scale levels (Era, Period,
  Epoch, Age, All), AP megasequence and MFS columns, text size (Small 0.88, Medium, Large 1.15 for chart labels,
  popups and panels; exports keep print sizes), and Reset
  (whole chart and first settings; edits are kept). Hidden time-scale columns are left out of exports too.
- Find a formation searches unit and member names and, on a pick, adds the country, area and ages if needed,
  zooms to the unit, outlines it in orange and pins its popup.
- Share this view gives a link whose address after `#columns?` holds the view: `c` countries, `a` areas
  (`SAU-1-2`), `y` and `o` ages, `z` zoom over the fitted view, `t` top age in view, `h` hidden columns, `m` MFS lines
  (`all` or codes), `l=p` patterns, `s` text size. The address bar follows the view as it changes.
- One font, Arial, Helvetica, sans-serif, on the page and in the figures. The `.grid` is `width: max-content` so the
  sticky time scale and headings hold when the chart is wider than the screen.
- Edit mode is switched off since 2026-12-20 (Abdullah's ask): `EDIT_TOOL = false` near the top of `js/app.js` hides the
  pencil, skips edits stored in the browser and hides the Change history tab. Set it to true to bring it all back.
- Edit mode (pencil, when on): click a unit to select one occurrence, drag its corner handles, or type the four ages;
  set each side's contact type, teeth and size. Give a name and reason. Edits are kept in the browser
  (localStorage `ga-strat-edits`) as change-history records, shown in the Data page's history tab, and can be
  undone, cleared, or exported as JSON or CSV for loading into the database. They do not reach the database by
  themselves.

## Style rules

- Site: Arial, Helvetica, sans-serif throughout, navy `#1B1F3C` ink, orange `#F1A93B` only for the active tool and highlights.
  Soft screen colours, never bright white: page `--bg #E9E7E1` (warm soft grey), panels, popups, bars and the
  chart area `--paper #F5F4EF` (muted off-white), text `--ink #22263A` and `--muted #50556A`. The chart's white
  fills show as `--paper` on screen through one CSS rule (`.app svg [fill="#FFFFFF"]`); exports keep white.
- Top bar: logo and "Geoscience Arabia" on the left, the three page tabs (Columns, Data, Sources) on the right;
  the logo also opens Columns. The short intro sentence opens the Sources page.
- Chart and exports in a journal figure style: Arial/Helvetica, a few fixed sizes (`SPEC` in `js/chart.js`,
  nothing under 6 pt in print), firm grid and frame, thin even strokes, heavier era and megasequence
  boundaries, no shadows or gradients.
- MFS lines when shown: dashed in Okabe-Ito colours by preservation (plate-wide `#D55E00`, sub-regional
  `#0072B2`, local `#009E73`), with a triangle where the MFS is identified in a country (hollow when uncertain).
- Legend has its own toolbar icon (`pLegend` and `legendList` in `js/app.js`), with the Flat colour / Pattern choice on top. It
  lists only what the current view holds, in a panel on screen (two columns on phones) and below the chart in exports.
- Exports: what is in view, on white, at single column (89 mm), double column (183 mm) or full page
  (183 × 247 mm), with the logo small in the top-left corner, title, legend and source line (naming the Red Sea works when those areas show) saying that
  sub-column areas and lateral contacts are approximate. Only MFS lines that are on are drawn. SVG and PDF are
  vector; PNG is 300 dpi. In a single-column export of all countries, names shorten to codes when they do not fit.
- Credit only the sources in the `sources` table and Natural Earth for outlines. The column order and general
  chart conventions are the only things taken from the user's reference chart: never open that chart's file,
  copy its unit shapes, colours or artwork, or name or credit its publisher anywhere.

## Arabic version

The site has an EN / عربي switch in the top bar. The choice is kept in this browser (`localStorage` `ga-strat-lang`) and in
share links (`lang=ar` after `#columns?`; a view link without it opens in English).

- `web/js/i18n.js` (`window.StratI18n`, loaded before the other scripts): `lang`, `ar`, `_(english, arabic)` for page text,
  `tr(group, english)` for data names (falls back to English), `svg()` wraps Arabic SVG text as one right-to-left run,
  `fold()` for Arabic search, `set()` and `on()` for the switch. Static HTML carries `data-ar`, `data-ar-tip`,
  `data-ar-label`, `data-ar-ph` and `data-ar-title`; the Sources page has an English and an Arabic block (`data-lang`).
- Names and terms: curated lists in `i18n/` (`names_core.txt` unit names without the rank word, `members.txt`,
  `terms.txt` countries, time scale, lithologies, megasequence text, MFS ages, general terms, `places.txt` regions, areas
  and area descriptions, `notes.txt` unconformity names and notes). `python3 -I scripts/build_ar.py .` builds every unit's
  full name (تكوين / مجموعة / سلسلة / حجر … الجيري …), composes the placement notes, stops if any shown value has no Arabic,
  and writes `i18n/ar_terms.csv` and `web/data/ar.js`. `python3 -I scripts/make_terms_sheet.py . i18n/Arabic_terms_sheet.xlsx`
  writes the review sheet (rows to check shaded). Adding a unit, member, region or note means adding its Arabic here first.
- Font: IBM Plex Sans Arabic (OFL) in `web/vendor/fonts/` (woff2 for the screen; `plex-arabic-ttf.js` holds TrueType,
  loaded only for an Arabic export: embedded in SVG and PNG, registered with jsPDF for PDF).
- Right to left: the page uses `dir="rtl"`; the chart is mirrored, not redrawn: `StratChart.mir(svg, W)` flips each part
  within its width and turns every text back (level text swaps start and end anchors; upright text keeps its side). The
  time scale stands on the right (era outermost), Jordan's column next to it. The scroll box stays left to right; the axis
  and corner are sticky on the right. Data left and right are shown mirrored, so the Arabic edit panel and popups name the
  data's left side "اليمين". Exports mirror the whole figure except the logo (top right).
- PDF: jsPDF lays out Arabic itself; `export.js` passes text holding Arabic with right-to-left options so brackets turn
  the right way.
- Brand: in Arabic, Geoscience Arabia is علوم الأرض العربية (Abdullah's wording): header, footer, figure subtitle, source line
  and PDF creator. The logo is the same in both languages.
- Kept in English or Latin: references and DOIs, Ma numbers (unit م.س), MFS and megasequence codes, letters in names
  (عرب D), GitHub issue text from the "+" and feedback forms (with English names). Formation popups show the English name
  under the Arabic one; the Data page adds an English-name column.
- Test both languages at 1440 × 900 and 390 × 844, and compare the English pages with the previous version.

## Under review notice

Since 2026-12-20 the site says it is under review, in both languages, until Abdullah says the review is done:
- an orange strip (`#review` in `web/index.html`) fixed above the top bar on every page; `js/notice.js` measures it into `--warnH`, which moves the top bar and the chart down;
- a notice box (`#notice`) that covers the site on every visit until it is closed with its button or Escape;
- "UNDER REVIEW" and "قيد المراجعة" printed large and diagonal across every SVG, PNG and PDF export (`underReview()` in `js/export.js`), so the Arabic font loads for exports in English too.

Also since 2026-12-20, right-clicking anywhere but a form field shows a short copyright note (`#cnote`, set up at the end of `js/notice.js`) in place of the browser menu, and the footer reads "© Geoscience Arabia. All rights reserved." / "© علوم الأرض العربية. جميع الحقوق محفوظة.". These stay after the review unless he says otherwise.

To take the under review parts away later, remove `#review`, `#notice` and the `js/notice.js` script tag from `index.html` and the `underReview()` call in `exportFigure()`, and only when he asks.

## Feedback form

Since 2026-12-20 the feedback and "+" forms in the popups post to Abdullah's Google Apps Script web app (`FORM_URL` in `js/app.js`), which writes one row to the "Submissions" tab of his sheet GA_stratigraphy and emails a confirmation to the visitor and an alert to info@geosciencearabia.com. The script is `apps-script/Code.gs` (private repo only); it finds every column by its header text. Name and Email are required, a hidden box and a 3-second minimum catch bots, and the page allows one send every 30 seconds and five an hour per browser; the script allows five per email address in 10 minutes and 40 an hour in all. A page link with `u=<formation id>`, `mfs=<code>` or `ap=<code>` opens the site on that item, with its popup pinned, once the under review notice is closed; pasting such a link into an open tab does the same. After changing the script he redeploys with Deploy > Manage deployments > Edit > Version: New version > Deploy, which keeps the same link.

## Member ages (draft)

Since 2026-12-20 (Abdullah: "We will review all by the end, we need to have draft for now") members carry draft ages
researched from open published works. `scripts/member_ages.jsonl` is the master list, one member per line: `id`, `age`
(the source's words), `stages` ("late Caradoc", "Wuchiapingian-Changhsingian") or `frac` ("Aptian:0.8-Albian:0.7",
fractions up from the stage base as the Middle East Geologic Lexicon gives them), `src` (a key in `refs_added.json`),
`pages`, `conf`, `hand`, `via` (for second-hand ages), `url` (the page read), `note`. Rules: facts only; no guessing; a
member with nothing reliable stays out of the file and shows "Age not known". Confidence: high where the work dates the
member itself; medium where the age is broad or second-hand; low for the age of the same unit in another country or of
the whole formation. `build_member_ages.py` places stages on GO1996 (early, middle, late = thirds; earliest, latest =
last tenth; Wuchiapingian and Changhsingian in the Tatarian, Induan and Olenekian in the Scythian), notes ages outside
the formation range, appends new works to `bibliography` (`list = added`) and `sources`, and writes the review sheet.

On the site: with Show members on (off by default), dated members are drawn as slices inside every piece of their formation (`body()` in `js/chart.js`, only when `opts.members`,
clipped to the piece outline, drawn as a light band with solid edges at least 2 units tall so they show in the full
view, overlapping members side by side, names where they fit and clear of the formation name; legend "Member, draft
age"); when Show members is switched on, or the notice closes with it on, and no member name fits in view, a note
(`#mhint`) reads "Members shown. Zoom in to read their names." for 4 seconds. A link changes Show members only when
it holds `mem=1` or `mem=0`; a slice opens a member popup on click (key `e<member id>`, layout under The Columns
view); formation popups list each member with its age or "Age not known"; the Data page has a Members tab in the Units
group, where every draft age shows the Draft mark (`.draft`) until the team checks it; then set `age_status` to
`checked` and drop the mark. Popups no longer show the Draft mark (Abdullah, 2026-12-21).

Second pass (2026-12-21, Abdullah's GO, https://mideastlex.geolex.org first): 73 of 187 members dated. Members the
book lacks go in `scripts/members_added.jsonl` (`id`, `formation_id`, `name`, `before` or `after` a member id in the
source's order, `src`, `pages`, `url`, `note`); `build_member_ages.py` inserts them in `members.csv` at that place, so
the popup contacts follow the source, with `list_status = draft`. Their Arabic names go in `i18n/members.txt`, then run
`build_ar.py` and `make_terms_sheet.py`. Added so far: Jauf (Sha'iba, Lower and Upper Subbat, Murayr), Kharaib in Qatar
and the UAE (Lower and Upper Kharaib, Hawar), Chia Zairi (Darari, Zinnar), Soltanieh (Middle and Upper Dolomite; the
lexicon's Lower Shale is taken as Chapoghlu), Jabal Kibrit (An Numan, Umm Luj, Dhaylan), Kial (Rayaman, Yuba, Nakhlah,
Sidr). Informal units (Habshan 1-6, Dhruma D1-D7, Upper, Middle and Lower Dhruma) are left out. Modern stages are placed
on GO1996: Tremadocian = Tremadoc, Darriwilian = Llanvirn, Paibian, Jiangshanian and Cambrian Stage 10 in thirds of the
Merioneth. Popup References list the age's work, then the work that lists an added member. The review sheets
(`i18n/*.xlsx`) are kept in the private repo only (Abdullah, 2026-12-21: "push them").

## Type localities (draft)

Since 2026-12-21 (Abdullah's GO) units can carry draft type localities. `scripts/type_localities.jsonl` is the master
list, one place per line: `kind`, `name` (exact unit name), `formation` (members), `place` (as the source gives it),
`country`, `lat`, `lon` (null when no reliable position), `coords` (as written), `located` (`source`, or the GeoNames
place used, "Approximate: <name> (<kind>) in GeoNames, id <n>"), `ref` (a source key such as `MEGL`, a key in
`refs_tl.json`, or `bib:<id>` for a row of the book's list), `pages` (for the lexicon, "<entry> entry"), `conf`, `note`.
Main source: the Middle East Geologic Lexicon (mideastlex.geolex.org, Abdullah's pointer); its "Type Locality and
Naming" section was read for all 189 entries matching site units (2026-12-21); Iraq, Iran, Syria, Turkey and Kuwait
entries gave none. Rules: a well is pinned at its oil field; long features (escarpments, wadis with no point given) get
no pin; where GeoNames has two places of the name, no pin until the team picks one; the Burqan entry's swapped latitude
and longitude are swapped back with a note. GeoNames (CC BY 4.0) is in `sources` and credited on the Sources page.

## Moving the front end to PostgreSQL

`js/datasource.js` reads `window.STRAT_DATA` today, and `js/map.js` reads `window.STRAT_GEO`. To switch, serve one
JSON array per table at `GET {baseUrl}/{table}` (for example with PostgREST on schema `strat`, including
`sub_columns`, `unit_occurrences`, `contacts`, `lateral_links` and `change_history`), then add a small inline script
before `datasource.js` that sets `window.STRAT_CONFIG` to an object with `source` set to `'api'` and `baseUrl` set to
the API address. The column names in the API must match the CSV headers. Edit mode then posts its exported
records to the API instead of keeping them in the browser, with the editor and reason set on the session so the
database audit records them.
