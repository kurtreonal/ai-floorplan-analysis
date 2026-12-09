# Legend artwork and floor-plan controls

Updated 2 November 2026.

## What changed

- Gallery cards, the placement preview, placed/corrected symbols, the older detection review, saved canonical views and Admin previews use source raster artwork. The schematic SVG fallback is removed from these paths.
- The same image resolver serves every legend ID. Exact uploaded artwork and exact source crops take precedence; an equivalent label can supply a missing image without changing IDs, class meanings or geometry.
- Older pinned PDF preparations lacked `annotation_layer`. Their authored Lxx crops are now supported, including the real wiring-pattern images.
- Empty image margins are trimmed for display. Stored artwork, reference files and original floor plans remain unchanged.
- The shared browser image cache refreshes all mounted artwork after an Admin image change, including aliases. Failed loads do not poison subsequent requests. A genuinely unavailable image uses an explicit neutral marker rather than a different device icon.
- An unmapped detection can display its original image crop. Moving the device keeps that original crop; changing its class does not reuse the old class's pixels.
- Client publications include only images referenced by their already-authorized approved layouts. The general legend image/catalog endpoints remain restricted to Admin and Designer.
- The floating gallery is taller, with larger images that do not shrink inside cards. Category controls are compact. Admin preview images are larger too.
- The gallery retains the current plan's allowed legend list during a BOM refresh, instead of briefly exposing other layouts' devices.
- Add floors is an always-visible compact row. Uploading opens on demand, and create-from-scratch has a compact entry point. Saved plans remain in their table below these controls.
- Admin project intake has no layout chooser. Intake no longer posts a project-level layout default, and the legacy default is removed from project details. Designer-managed per-file layout selection remains available. Installation-service choices remain separate project requirements.

## Restored images

Four missing images were recovered from the existing reviewed portable source drawings. Source JPEG SHA-256 values were verified before cropping. The crop records are in `storage/previews/legend-repair/restored-images.json`.

| Legend ID | Source | Display artwork |
| --- | --- | --- |
| 1749 | sheet-29:L25 | Plain modular telephone-outlet triangle |
| 1774 | sheet-47:L03 | Boxed floor-mounted duplex data outlet |
| 1776 | sheet-50:L02 | Manual pull station with strobe |
| 1612 | sheet-10:L05 | Reviewed NEMA-3R enclosure graphic for the legacy enclosed-breaker display |

These are image bindings only. They do not merge device classes, change component pricing, approve a layout or retrain a detector. Existing uploaded artwork was preserved. No duplicate legend definitions were created.

## Verification

- PASS: backend restarted and `/health` returns `status: ok`.
- PASS: all 102 active legend entries resolve to readable PNG images; 65 distinct display labels were inspected in contact sheets.
- PASS: four recovered crops checked against their source context, with table borders and neighboring labels excluded.
- PASS: Client publication image assembly excludes rejected and unreferenced symbols; an empty publication exposes no artwork.
- PASS: focused ESLint, production Vite build and patch whitespace checks. The existing large-bundle warning remains.
- PASS: live Designer gallery loaded all 21 available device images. Ceiling-light placement matched the selected source image; repeated placement worked. Temporary placements were undone and the editor reported no unsaved changes. Nothing was saved or submitted.
- PASS: live project page showed compact floor controls and the saved floor-plan table; the upload form is closed until requested.
- NOT TESTED: complete Admin/Client account workflows, every device interaction in 3D, and browser/device size combinations. No test files were written.

Review artifacts are under `storage/previews/legend-repair/`.

## Main implementation files

- `backend/app/services/legend_glyph_service.py`, `backend/app/api/routes/symbol_legends.py`, `backend/app/api/routes/client_workflow.py`.
- `frontend/src/features/detection-review/legendArtwork.js`, `LegendDeviceGlyph.jsx`, `DeviceLibrary.jsx`, `DevicePicker.jsx`, the detection canvases/page and `devicePresentation.js`.
- `frontend/src/features/admin/AdminLegendPreview.jsx`, `adminCatalog.css`.
- `frontend/src/features/projects/ProjectFloorUploadPanel.jsx`, `CreateProjectFloorForm.jsx`, `ManualFloorPlanForm.jsx`, `ProjectDetailsTable.jsx`, `projectIntake.js`, `ClientPortal.jsx`, `projects.css`.
