# Symbol catalog gaps (16 December 2026)

Phase A of the symbol catalog plan: which symbols on the shared drawing sets have no
catalog entry, so they can't be labelled yet. Text only; the drawings stay in the private
data root.

## Scope and method

- **Read:** the 17 legend sheets of the **training** set ("SD3 training v1": sets 02–07,
  09–13, 15–17, 19 ×2, 20). Each legend line was transcribed and compared with the 70
  distinct catalog names (drawing tags like `[sheet-51:L08]` removed).
- **Not read on purpose:** the 6 legend sheets of the **sealed test** set (sets 01, 08,
  18, 22, 23, 24). Test pages and their legends are never used for class design
  (`docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`). A test symbol with no catalog entry is
  labelled "out of catalog", which is allowed.
- Wording rule (owner decision): only an identical description counts as the same
  symbol. A different wording is listed as missing, with the nearest existing entry, so
  the reviewer can decide.

## Summary

- Power and lighting legends (sets 02–06: duplex 3-prong power outlet, GFCI outlet,
  floor outlet, panelboard, NEMA-3R, circuit homerun) are **fully covered**.
- Almost all gaps are in **security / access control, CCTV, fire detection and
  structured cabling** (sets 07, 09–13, 15–17, 19, 20).
- **UPS convenience outlet and special purpose outlet do not appear on any training
  legend.** UPS appears only as equipment (uninterruptible power supply). Adding them
  needs a glyph from VED's own drawings or a labelled PEC reference (see below).
- **Letter-coded symbols** (a box or circle with letters: CR, BG, EL, SCP, NVR, FACP …)
  make up about half the gaps. They can be labelled now; detecting them reliably needs
  reading the letters (SD4).

## Missing symbols (training legends)

Sets = how many training drawing sets show the symbol. Glyph: **drawn** (a shape) or
**letters** (a box or circle identified by its letters).

### Security and access control

| Symbol | Sets | Glyph | Nearest existing entry |
|---|---|---|---|
| Security control panel (SCP) | 3 (10, 13, 16) | letters | — (only "Circuit home-run to security control panel") |
| Door access | 1 (10) | drawn (rectangle) | — |
| Door contact (D / DC) | 3 (11, 17, 19) | letters | Magnetic door contact |
| Electromagnetic lock (EL) | 1 (11) | letters | — |
| Proximity card reader / card reader (CR) | 3 (11, 17, 19) | letters | — |
| Emergency break glass (BG / EBG) | 3 (11, 17, 19) | letters | — |
| Input module (IM) | 1 (11) | letters | — |
| Card reader module (CRM) | 1 (11) | letters | — |
| Security management system panel (SMS) | 1 (11) | letters | — |
| Card access control panel (CACP) | 2 (17, 19) | letters | — |
| Access control pull box (ACPB) | 2 (17, 19) | letters | Pull box |
| Push button (PB, access control) | 2 (17, 19) | letters | Push button / Push button switch (same wording exists) |

### CCTV

| Symbol | Sets | Glyph | Nearest existing entry |
|---|---|---|---|
| Network video recorder (NVR) | 4 (10, 11, 17, 19) | letters | — |
| IP-based CCTV camera | 1 (11) | drawn | CCTV camera |
| 19" color LCD main monitor | 1 (11) | drawn | — |
| Uninterruptible power supply (UPS) | 1 (11, CCTV and fire) | letters | — |
| Junction box (4" × 4") | 3 (11, 13, 15, 16) | drawn (circled J) | Utility box, Pull box |

### Fire detection and alarm

| Symbol | Sets | Glyph | Nearest existing entry |
|---|---|---|---|
| Heat detector (HD) | 1 (07) | letters in circle | — (no heat detector in the catalog) |
| Addressable smoke detector (S) | 1 (11) | letters in circle | Smoke detector |
| Addressable heat detector (H) | 1 (11) | letters in circle | — |
| Addressable monitor module (M) | 1 (11) | letters | — |
| Addressable control module (C) | 1 (11) | letters | — |
| Addressable manual pull station (F) | 1 (11) | letters | Pull station |
| Fire alarm strobe light with sounder (S/L) | 1 (11) | letters + drawn | Horn with strobe light |
| Fireman's telephone jack | 1 (11) | drawn | — |
| Fire alarm box (FAB) | 1 (10) | letters | — |
| Building smoke detector (existing) (BSD) | 1 (10) | letters | Smoke detector |
| Existing smoke detector | 1 (09) | letters | Smoke detector |
| Existing sprinkler head (SH) | 1 (09) | drawn | — |
| FDAS wiring in conduit concealed in ceiling | 1 (07) | line marked FA | Raceway conduit concealed in ceiling |

### Structured cabling and communications

| Symbol | Sets | Glyph | Nearest existing entry |
|---|---|---|---|
| Single or duplex voice / telephone outlet (RJ, Cat6) | 3 (12, 13, 15) | drawn | Single voice outlet, Telephone outlet, modular type |
| Single or duplex data outlet (RJ, Cat6) | 4 (09, 12, 13, 15) | drawn | Single data outlet |
| Duplex data outlet (wall) | 1 (19) | drawn | Duplex floor-mounted data outlet |
| Data outlet, modular type (incl. pop-up) | 1 (11) | drawn | Single data outlet |
| Telephone terminal cabinet (TTC) | 2 (13, 15) | letters | — (only "Circuit home-run to telephone terminal cabinet") |
| Stainless telephone terminal cabinet (STTC) | 2 (13, 15) | letters | — |
| Datacom rack (DCC) / data & server | 3 (12, 13, 15) | drawn + letters | — (only "Circuit home-run to datacom cabinet") |
| WiFi access point (ceiling mounted) | 2 (13, 15) | drawn | — |
| Cat6 cable homerun (hash marks = cable count) | 1 (11) | line | Circuit home-run to datacom cabinet |

### Raceways and lines (wording differs from existing entries)

| Symbol | Sets | Nearest existing entry |
|---|---|---|
| Circuit run embedded in floor or wall | 4 (12, 13, 15, 16) | Raceway conduit concealed under floor |
| Circuit run concealed inside partitions or ceiling void | 5 (10, 12, 13, 15, 16) | Raceway conduit concealed in ceiling |
| Security management system layout (line style) | 1 (11) | — |
| Fire alarm system layout (line style) | 1 (11) | — |

### Not electrical (decide whether to include)

| Symbol | Sets | Note |
|---|---|---|
| Wall-mounted type FCU (AC) | 1 (09) | Mechanical unit; its power outlet is the electrical item |

## Requested by the owner but not on any training legend

| Symbol | Price type | Glyph source |
|---|---|---|
| UPS convenience outlet | `ups_outlet` (added in Phase B) | PEC reference |
| Special purpose outlet | `special_purpose_outlet` (added in Phase B) | PEC reference |
| GFCI duplex outlet (already in catalog) | `duplex_outlet`, kept apart by the protected word "GFCI" | exists |
| Weatherproof duplex outlet (already in catalog) | `duplex_outlet`, kept apart by the protected word "weatherproof" | exists |

## Catalog clean-up found on the way

- **Test leftovers in the live catalog:** `TEST` and three `j5-7b352b0b…` entries
  (active / inactive / second) are fixtures from an old test, not drawing symbols.
  They were already inactive (checked 17 December 2026).
- **Exact duplicates:** 24 names appear 2–6 times. Phase B treats each set as one symbol
  (see below).

## Decisions (owner, 16 December 2026)

- **Add all four groups:** security and access control, CCTV, fire detection and alarm,
  structured cabling.
- **Near-matches become their own entries** (exact-wording rule), e.g. "Circuit run
  concealed inside partitions or ceiling void" is added next to "Raceway conduit concealed
  in ceiling".
- **UPS convenience outlet and special purpose outlet** use PEC reference glyphs, labelled
  as references for VED to confirm.
- **Test leftovers** (`TEST`, three `j5-7b352b0b…`) stay inactive, not deleted.

## Phase D result (17 December 2026)

`scripts/add_catalog_symbols.py` added the approved symbols to the live catalog through the
normal legend services, so each entry has a "created" history row. It runs as a dry run by
default; `--apply` writes. A second run skips everything already present.

- **50 entries added**, class IDs 1012–1061: 13 security and access control, 6 CCTV,
  14 fire detection and alarm, 13 structured cabling, 2 raceway lines, plus UPS convenience
  outlet and special purpose outlet. The catalog now has 156 entries, 152 active.
  (The CCTV group includes a plain "Junction box" from set 11 next to the 4" × 4" one.)
- **Glyphs:** 45 are cropped from their training legend sheet. UPS convenience outlet and
  special purpose outlet use PEC references 1.20.11 and 1.20.15, for VED to confirm.
  Three entries have no glyph yet, because the legend line is blank or covered by a scanner
  watermark: IP-based CCTV camera, fire alarm box, Cat6 cable homerun. Admin can upload one
  in the legend editor.
- **Test leftovers:** all four were already inactive; nothing changed.
- **Not added:** wall-mounted FCU (mechanical, not in the four approved groups).
- **Price types:** added in Phase B (below).
- The detector can't propose the new symbols until labelled examples exist and SD3 is
  trained. Designers place them from the device library, and labellers can label them now.

## Phase B result (17 December 2026)

The device library, detection review and Admin pages already showed identical names once,
by the exact-name rule (`legend_identity`; frontend `groupLegendChoices`). So Phase B
reuses that rule instead of adding an alias table (owner's choice, 17 December 2026).
Nothing in the database is renamed, merged or deleted.

- **One canonical entry per symbol:** `legend_identity.canonical_ids()` maps each catalog id
  to the lowest active id with the same name (ignoring the `[sheet-…]` / `[pdf-…]` tag).
  The other ids stay valid aliases, so old plans, labels and corrections keep working.
- **Labelling:** the picker lists each symbol once ("2 legend sheets" when it came from
  several). A label saved with a duplicate's id is stored under the canonical id, and
  detector suggestions use it too. The export adds `canonical_legend_id` and
  `canonical_legend_name` to every item, so older revisions that hold a duplicate's id
  still name one symbol. SD3 (Phase E) should train on these fields.
- **Price types:** `ups_outlet` and `special_purpose_outlet` are new; Admin assigns their
  products and prices in Material assemblies (none exist yet, so they show as price gaps).
  GFCI and weatherproof outlets keep `duplex_outlet`, because pricing already keeps them
  apart: "GFCI" and "weatherproof" are protected words, so a GFCI outlet never takes a plain
  duplex product (checked on the live catalog). New types would only have meant retyping
  the four existing GFCI and weatherproof products.
- **Not changed:** the detector still has 80 per-sheet classes (Phase E retrains on
  canonical symbols), and detection review already shows identical names once.
