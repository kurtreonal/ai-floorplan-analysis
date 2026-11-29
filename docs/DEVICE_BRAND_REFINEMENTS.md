# Device brands, authored previews and exact-SKU pricing

Updated November 3, 2026.

## Designer workflow

Device product settings now contain one **Brand and model** selector, grouped by
manufacturer. Selecting a listed product saves it immediately; there is no
device **Apply product** step. Choosing a particular model also avoids silently
selecting the first or cheapest model belonging to a brand. Compatible batch
selections use the same workflow. Mixed products are identified explicitly.

Writes retain the existing candidate-run/class checks, optimistic version and
idempotent request ID. Controls disable during a write; a failed write restores
the previously displayed choice and offers a retry. **Use plan default** removes
the individual override. **Done** closes the settings. Wiring's existing combined
wire/conduit/conductor form continues to save its related fields together.

After a successful device write, Three.js receives the selected product identity
immediately while the backend BOM recalculates. The last scoped BOM remains
available during refresh, preventing a temporary generic model or disappearing
editor. Backend results replace the temporary visual identity once their saved
selection revision catches up. No frontend quantity/total calculator was added.

## Price policy

Existing VED prices, recipe contents and historical price records are preserved.
There are no official prices in the renderers or Blender assets.

The dated quote import adds only previously unpriced component SKUs:

- Ten exact Royu SKUs use the manufacturer's **May 2025** published SRP. Their
  provenance explicitly says May 2025; this is not represented as a negotiated
  VED quote or a guaranteed present-day retail price.
- Four exact Omni products use the official store's live PHP offers checked
  November 3, 2026. Tax treatment was not stated; shipping is excluded.
- Two additional VIGI C240 lens variants use distinct, live JG Superstore offers:
  **2.8 mm: PHP 3,590; 4 mm: PHP 3,490**, tax included, shipping excluded.
  The broad pre-existing C240 entry remains unpriced. Its price must not be
  inferred from one of these variants.

These 16 component offers price 17 partial assemblies, because the Royu duplex
data assembly contains two of the same LAN module. Existing incomplete-scope
flags remain in place. The selector shows **Listed components**, explains omitted
installation parts, and exposes **Included parts and quote basis**. It does not
present a component subtotal as a complete installed assembly.

The remaining 55 unpriced options require an exact supplier quote and, where
applicable, specification of the model, lens, rating, base, enclosure or finish.
Foreign-currency prices and neighbouring model prices were not substituted.

Reproducible import data and commands:

```powershell
$env:PYTHONPATH = "$PWD/backend"
backend/.venv/Scripts/python.exe scripts/publish_brand_reference_quotes.py
backend/.venv/Scripts/python.exe scripts/publish_brand_reference_quotes.py --apply
backend/.venv/Scripts/python.exe scripts/publish_planning_catalog.py docs/catalog/device-brand-skus-2026-11-03.json --admin-id 108 --apply
```

The first command is read-only. Both importers preserve already-priced SKUs on a
rerun. `publish_brand_reference_quotes.py` also verifies that existing price
records and previously priced assembly documents/snapshots remain unchanged
before committing its transaction. The existing pricing/assembly services
append price history and audit records; no schema changes are needed.

## Blender and Three.js

`scripts/author_brand_devices_v3.py` authors the 108 catalog previews, including
the two specific VIGI lens variants. It exports GLB with original geometry,
weighted manufacturing normals, PBR materials and Draco compression. Each model
is below the 250 KB budget. Decoder files are served locally from the installed
Three.js package, with its license; no runtime CDN is required.

Refinements include through-cut receptacle/jack openings, recessed contacts,
separate rocker mechanisms, mounting yokes, fixing slots, hinged covers,
smoked camera domes with internal optics, tube end caps, true utility-box
cavities, and manufacturer-specific detector/keypad forms. Reference inspection
corrected, among others:

- Horing Lih AH-9717: circular press call point, rather than a square break-glass unit.
- Horing Lih AH-03127-BS: cylindrical sounder/beacon with radial grille.
- Horing Lih AH-8321: raised flat head, chamber screen and tapered ribs.
- Hochiki SOC-24V and System Sensor 2W-B: distinct housings/chamber openings.
- Hikvision DS-PKA-WLM-868: circular keypad; Bosch B915: its 3-column/5-row key arrangement.
- Dahua ARK30T-W2: a touch keypad without the previous invented LCD/key layout.
- Belden AP500412: side-by-side ports beneath the raised lid.
- Royu WD switch reflectors, receptacle earth orientation and floor-box hinges.
- Fumaco TT00475: rectangular 12 x 24-inch single-tube fitting.

Asset lookup uses the saved material code, not a fuzzy brand-name match. The
original v2 files remain available as a rollback. Original uploaded drawings,
canonical positions, connection terminals, mounting defaults, conductor rules,
wire sizing and quantity calculations are unchanged.

## Accuracy limits and review

These are photo/drawing-referenced authored previews, **not manufacturer CAD**.
Illustrative fit to the existing device-placement envelope remains in place.
Their bounds are not an engineering dimensional specification. Details inferred
from photographs still need visual review; no claim is made that all 108 are
exact manufacturing replicas.

Family-only entries (for example Masterpact MTZ, ABB Emax 2, distribution panels,
troffers and service meters) explicitly remain representative until an exact
ordered configuration is supplied. A family name cannot establish a unique
housing, rating, complete assembly or price. This is a remaining requirement for
strict exact-SKU replication, not a completed accuracy gate.

Manufacturer/supplier references include the Royu published price list,
Panasonic Full-Color Wide catalogue, Dahua/TP-Link camera sheets, Bosch B915
datasheet, Horing Lih catalogue, Hochiki SOC-24V sheet, Honeywell i3 installation
drawings and the Belden APAC catalogue. Raw research photographs stay in ignored
local preview storage and are not embedded in the shipped meshes.

Review artifacts are under
`storage/previews/brand-refinement-2026-11-03/`: seven comparison JPGs,
`coverage.json`, the catalog before/after inventory, and the remaining quote/model
gap inventory. No test files were added.

## Verification

- PASS: quote import preservation checks; existing 36 priced VED recipes/history retained.
- PASS: exact VIGI variants reconciled and added without replacing existing prices.
- PASS: device automatic-save browser check; backend BOM reflected the selected single device.
- PASS: authored GLB export and Blender coverage for all 108 catalog choices.
- PASS: production frontend build and focused JSX ESLint. Existing large-chunk build warnings remain.
- PASS: live compressed Royu model loaded without browser console errors; choosing it updated the backend BOM without an Apply button. The dated quote basis was visible.
- PASS: temporary device override removed; original seven Panasonic switches and PHP 22,628.83 draft total restored. No unsaved geometry changes remained.
- NOT TESTED: bulk-selection and failure/retry paths in the live browser. No automated test suite was run and no test files were added.
- BLOCKED: a strict exact-SKU replica claim for family-only entries needs ordered model/configuration details; the remaining unpriced entries need exact supplier quotations. Their gap inventories are included in the review archive.
