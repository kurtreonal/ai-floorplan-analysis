# Workspace device library

## Deployment plan

1. Use the approved legend catalog and existing layout restrictions. Group
   duplicate display entries while preserving each approved legend ID and alias.
   No new device classes, prices, schema or dependencies are introduced.
2. Open a floating visual library from the left tool rail. Cards show approved symbol
   artwork, full device names, categories and current draft counts. Search
   includes available names, codes and aliases. Category icons explicitly marked
   Symbol unavailable cover entries without approved artwork.
3. Clicking a card activates the existing 2D placement tool and cursor preview.
   Every canvas click adds another copy until Stop placing or Escape. The same
   draft continues to drive 3D, BOM quantities and normal saving/submission.
4. Start with the library closed. Open it over the canvas without reserving a
   column or shrinking the drawing. Drag its header to move it; focused arrow
   keys also move it, and Home or Reset restores its initial position. It stays
   within its canvas bounds, supports minimize/expand and close, and remains
   open while placing repeated devices. Selecting from 3D switches to Edit 2D.
   Search, filters, native keyboard buttons, selected states, a placement counter,
   and Stop placing provide clear feedback. Placement is unavailable while a
   stroke is unfinished or the draft is being saved. Admin remains read-only.
5. Build the frontend and reload the normal local application. The backend image
   endpoint also needs the accompanying manual-drawing authorization fix, so
   restart the backend if automatic reload is disabled. Deployment to a remote
   environment uses the existing release process; no remote push is included.

## Implementation

- `DeviceLibrary.jsx` and `deviceLibrary.css`: visual catalog and placement status.
- `FloatingDeviceLibrary.jsx`: canvas portal, bounded movement and compact controls.
- `ReviewToolRail.jsx`: left-side entry with no permanently occupied device column.
- `DemoInterpretationPage.jsx`: approved choices, existing placement callbacks,
  canvas focus and a compact Stop placing hint.
- `workspace.css`: keep the collapsed inspector button inside the viewport.
- Review-image service/repository: allow an authorized manual drawing to load its
  reference image, while detection-only callers retain their existing job filter.

## Verification

Initial library delivery: frontend lint and production build were run. An isolated authenticated preview
used a temporary project in a rollback-only database transaction. Browser checks
covered desktop cards and search, three consecutive placements and live counts,
Escape, a 390px mobile viewport, library dismissal after selection, and selection
from 3D returning to 2D. Temporary records and generated references are removed;
the live project data and original uploads are preserved. No test files added.

Floating revision: lint and production build passed. An isolated UI preview
confirmed zero reserved canvas padding, opening, selection, keyboard movement,
minimize/expand and close. Pointer dragging and the revised layout on physical
touch devices remain for manual review; the browser viewport override did not
apply during this revision. No test files were added.
