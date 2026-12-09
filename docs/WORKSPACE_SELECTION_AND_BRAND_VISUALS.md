# Workspace selection, legend transparency and brand visuals

Implemented November 2–3, 2026. No test files were added.

## Using the workspace

- In Select mode, **Shift + click** a device, wiring path or wall to add/remove it from the selection. This works on the 2D drawing, in 3D, and in the item list. A regular click replaces the selection. The list does not move the camera while extending a selection with Shift.
- The inspector shows the selection count and applicable batch controls. Device symbols/heights, wall heights/thicknesses and wiring placement/heights/depths/conductor counts/circuit names can be applied together in one draft history entry. Empty fields retain existing values.
- Product settings offer the intersection of compatible products for selected devices. Different device types without a compatible product in common cannot receive an arbitrary shared product. Material changes retain the existing server revision checks and backend validation.
- Joined wiring segments retain their shared assignment rules. A batch assignment can therefore include joined segments beyond the directly selected paths; the inspector explains this.
- Batch attribute edits remain in the unsaved draft until Save. Product choices use the existing explicit Apply product action. Moving/dragging individual geometry is disabled while several items are selected, so a batch selection cannot accidentally drag only one member.
- A selected wire displays its individual **horizontal drawing length** on the canvas and in the inspector, in mtrs. Unscaled geometry displays source pixels with a scale reminder. This is separate from BOM vertical runs, conductor multiplication and purchase quantities. The 3D inspector carries the same drawing-length label.

## Legend images

Display PNGs now remove white paper, trim excess margins and preserve antialiased/color ink with transparency. This applies to the active legend endpoint, approved Client artwork payloads and PEC reference previews. Stored originals and source crop checksums remain unchanged. The canvas no longer adds an opaque white rectangle around a valid legend image.

Six existing gang-switch definitions received new artwork revisions:

| Display | Existing legend IDs |
| --- | --- |
| S1 | 1784, 1800 |
| S2 | 1785, 1801 |
| S3 | 1786, 1802 |

The supplied drawing crops use S/Sa, Sab and Scde. The PEC reference uses S and subscripted multi-switch notation. The new PNGs render the owner's explicitly requested S1/S2/S3 numeric display convention in that switch style; they are not claimed to be verbatim crops of an S1/S2/S3 drawing. Detector class IDs, training labels, pricing and geometry were not changed. Previous artwork remains in history. `scripts/update_switch_display_artwork.py` previews by default; `--apply` appends only changed images and records the Admin audit action. A second application appended zero revisions.

## Blender → Three.js

`scripts/author_brand_devices.py` exports original low-poly GLBs for all **106 current active assemblies**, using the source manifest in `docs/catalog/device-visuals-2026-11-02.json`. Three.js selects the model by the exact saved `product_identity.code`. No fuzzy brand matching or price constants were added.

Assets are under `frontend/public/studio-devices/brands-v2/`; `deviceVisualAssets.json` contains the runtime mapping. Each GLB is below 250 KB; the largest is approximately 139 KB and all 106 total approximately 5.38 MB. These are individually loaded and cached, not all fetched upfront.

The meshes depict catalog/model or family configurations, including Royu Wide rockers/reflectors, Panasonic modular switches, stainless/white outlet plates, CCTV housings, downlights, detectors, controls and enclosures. They are **catalog-based visual approximations**, not manufacturer CAD or certified dimensions. Aspect ratio is retained while fitting the existing device envelope. Saved anchors, mounting rules, wiring terminals, electrical standards and authoritative quantities remain unchanged.

Research references include:

- [Panasonic Full Color Wide Series](https://ecm.mea.panasonic.com/product-category/wiring-devices/american-standard/full-color-wide-series/)
- [Royu manufacturer catalog, Wide Series page 11](https://www.fireflyelectric.com/wp-content/uploads/2025/09/Price-List-Royu-Electrical.pdf)
- [Omni Designer Series](https://omnionline.shop/collections/designer-series)
- [Dahua IPC-HDBW1230E-S-S4](https://material.dahuasecurity.com/uploads/soft/20231129/IPC-HDBW1230E-S-S4.pdf)
- [Hochiki conventional product references](https://www.hochikiamerica.com/conventional-system-datasheets)
- [LEDVANCE DL ALU DN200](https://www.ledvance.com/en-asia/professional-lighting/products/luminaires/professional-luminaires/downlights/downlight-luminaires-with-aluminum-housing/downlight-luminaires-with-aluminum-housing-c8461?productId=123702)

The checked manifest records each product's additional source references and whether it is a model approximation or family reference. Reference photos are not redistributed with the GLBs. New Admin-created products and views without a saved product identity retain the labelled representative fallback. Historical Client publications without per-device product identities also retain that fallback; their approved snapshots were not rewritten.

## Main implementation files

- Selection and batch editing: `workspaceSelection.js`, `BatchSelectionEditor.jsx`, `ObjectBrowser.jsx`, `DemoInterpretationPage.jsx`, `DemoInterpretationCanvas.jsx`, `WorkspaceProductEditor.jsx` and `batchSelection.css` under `frontend/src/features/detection-review/`.
- Measurements: `wireLength.js`, `draftRoomScene.js`, `draftWiringScene.js` and `DraftRoomPreview.jsx` under the same feature.
- 3D: `Viewer3DCanvas.jsx`, `CanonicalScene.jsx`, `DraftWiring3D.jsx`, `DeviceMesh.jsx`, `StudioDeviceAsset.jsx`, `studioAssets.js` and `deviceVisualAssets.json` under `frontend/src/features/viewer-3d/`.
- Artwork: `backend/app/services/legend_glyph_service.py`, `backend/app/api/routes/symbol_legends.py`, `LegendDeviceGlyph.jsx`, `legendArtwork.js` and `frontend/src/features/admin/LegendArtworkPicker.jsx`.
- Authoring/review: `scripts/update_switch_display_artwork.py`, `scripts/author_brand_devices.py`, `scripts/render_brand_device_review.py`, the visual source manifest and exported GLBs.

## Acceptance evidence

| Criterion | Status | Evidence |
| --- | --- | --- |
| Shift-select multiple items | PASS | Two devices selected from the item list; a second wiring path added directly with Shift-click on the canvas. Multi-selection persisted into 3D. Wall selections and matching inspector sections verified. |
| Batch edits and undo | PASS | Two devices both showed 1.4 mtrs, two walls both showed 3.2 mtrs, and two paths both showed conductor count 4. Each temporary edit was undone; the UI reported No unsaved changes. No draft was saved or submitted. |
| Compatible batch brands | PASS | Two selected one-gang switches offered Panasonic, Royu and Omni. No product change was submitted during verification. |
| Active legend transparency | PASS | All 102 active legends decoded as RGBA PNGs with transparent backgrounds and visible ink. |
| PEC preview transparency | PASS | All 62 reference previews decoded as RGBA with transparent backgrounds and visible ink. |
| S1/S2/S3 update and duplicate prevention | PASS | Six artwork revisions appended; a repeat application appended zero. No legend/class records were created. |
| Individual wire length | PASS | Path 1 displayed 5.493 mtrs; Path 2 displayed 2.443 mtrs. Both selected paths had separate canvas labels. |
| Blender exports | PASS | 106 GLB headers, file lengths, positive bounds and size budgets verified. Representative brand comparison rendered and visually inspected. |
| Live 3D asset | PASS | Panasonic switch rendered in the live workspace with its catalog-based visual label. |
| Frontend build / focused ESLint | PASS | Production Vite build and focused ESLint completed. Existing large-chunk build warning remains. |
| Backend health / Python syntax | PASS | Health endpoint returned ok; changed Python files parsed successfully. |
| Clean reload | PASS | The isolated review tab reported No unsaved changes and no new browser errors after reload. A prior warning occurred only while a hook dependency list was being changed through hot reload. |
| Full manufacturer fidelity / all 106 products individually in the live workspace | NOT TESTED | Visual approximations require the owner's review; no certified CAD or physical fit claim. |
| Full Admin/Client workflows and mobile breakpoints | NOT TESTED | Existing authorization and publication boundaries retained. |

Local review artifacts:

- `storage/previews/workspace-refinement/selection.jpg` — live multi-selection and individual wire lengths.
- `storage/previews/workspace-refinement/brand-device-review.png` — Blender comparison of representative brands/devices.
- `storage/previews/workspace-refinement/S1.png`, `S2.png`, `S3.png` — transparent switch artwork.

No new dependency, schema change, model retraining, price update, original-file replacement, commit or push was performed for this request.
