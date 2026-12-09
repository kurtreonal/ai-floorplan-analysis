# Admin configuration and comment UX

## Changed modules

- Password feedback: `PasswordFields.jsx`, `passwordFields.css`, `AdminUsers.jsx`,
  `AdminClients.jsx`, `AccountSignInSettings.jsx`, `SignInVerification.jsx`.
- Floating library: `FloatingDeviceLibrary.jsx`, `ReviewToolRail.jsx`,
  `DemoInterpretationPage.jsx`, `deviceLibrary.css`.
- Configuration: `AdminDefaults.jsx`, `AdminWiringPairs.jsx`, `AdminAssemblies.jsx`,
  `SearchableSelect.jsx`, `materialOptions.js`, `adminForms.css`.
- Comments: `NotificationCenter.jsx`/CSS, `designer_notifications.py`,
  `project_comments.py`, `project_service.py`, `client_workflow_service.py`.

## Implemented

- Shared password confirmation in Admin user/client forms, account password
  changes and recovery. A typed mismatch immediately shows a red field and
  accessible feedback; correcting either password updates the result. Native
  confirmation validity prevents submission while values differ. Existing
  server validation and password requirements remain authoritative.
- User roles use explained Designer/Client choices. Accounts with assigned
  projects retain their role until projects are reassigned.
- Shared new-plan defaults are grouped into heights/wiring assumptions,
  layout-specific products, drawing display and initial workspace view.
  Material choices in defaults, pairings and assembly components are searchable
  by name, category and code. Filtering never silently replaces a selected ID.
  Optional conduit alternatives stay in optional sections. No default heights,
  engineering assumptions, prices, material IDs or estimate formulas changed.
- Designer Comments includes all stored review decisions without the former
  50-event server cutoff. The UI initially renders 50 and offers older comments.
  Existing current Admin handoff instructions are also readable in a detail modal.
  New instructions and subsequent edits retain full text in assignment JSON,
  linked to an Admin activity identity; no schema change was required.
- Legacy instructions with no recorded activity show no invented date. Text
  overwritten before history existed cannot be reconstructed. Notification
  visibility remains limited to the Designer's active assigned projects.

## Verification

- PASS — focused frontend ESLint and production Vite build. Existing large-chunk
  warnings remain.
- PASS — isolated browser form preview: mismatch red border/aria-invalid/native
  validity before submit, matching confirmation clears the error.
- PASS — isolated notification preview: saved instruction modal, 50 initial
  review comments and access to all 65 through Show older comments.
- PASS — MySQL transaction-only checks through project creation, details editing
  and assignment: 2,000-character comment preserved in feed/detail, 58 comments
  retained, legacy notes available, another Designer excluded. User, project,
  assignment and activity row counts were unchanged after rollback; no files
  were touched by these database checks.
- NOT TESTED — complete application regression, physical pointer/touch dragging
  and revised mobile layouts. Preview viewport emulation did not apply.

No test files or new dependencies were added. Browser form previews never
submitted credentials or changed real accounts/settings.
