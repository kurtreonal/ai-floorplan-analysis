# Panel revision audit (T0.1)

Ticket T0.1 of `docs/PANEL_REVISIONS_PLAN.md`, covering panel items S1 (UI/UX), S2 (demo
bugs), S3 (cost estimation) and S26 (Designers add outlets). Audited on 18 December 2026
against `codex/vlm-localization-experiment` at `ce6d0ce`.

**Status: approved by the owner on 18 December 2026,** with decision D1 option 1 (the
approved BOM is the only Client cost). T0.2 implements A-01; T0.3 takes the rest.

## 1. How the audit was run

- **Role flows through the API.** A probe drove every role's steps with the FastAPI test
  client. It ran in one rolled-back transaction on the isolated `ved_electrical_verify`
  database (through `scripts/run_isolated_backend_tests.py`) and used only synthetic
  records:
  - Admin creates a Client and a Designer.
  - The Client sends a request and a message.
  - The Admin replies and assigns the project.
  - The Designer makes a blank plan, places devices and wiring, saves and submits.
  - The Admin approves and publishes.
  - The Client opens the publication.
- **Cost comparison.** A second probe priced one fixed fixture, the repository's synthetic
  pricing set (`fixtures/synthetic_pricing.json` with the delivered
  `ved-synthetic-pricing.xlsx` client workbook), through every cost path. The paths were
  the live planning BOM, the item-price commit preview, the CSV and XLSX exports, and a
  saved estimate snapshot with its CSV/XLSX. The conductor default was run at 3 and at 4.
- **Code reading** for paths the API cannot show: the PDF builder, the Admin publication
  form, the workspace save code and navigation links.
- **Browser** for the public pages only (landing page at desktop and phone width, sign-in).
  The audit had no test account in the development database. Real passwords were not
  used, so the signed-in screens were checked through the API and code reading, not by
  clicking (see §6).
- The probes are not committed. T0.3 turned the role-flow probe into a regression test,
  `backend/tests/test_role_flow_http.py` (finding A-10).

## 2. Role flows

| # | Step | Role | Result | Notes |
|---|---|---|---|---|
| 1 | Create Client and Designer accounts | Admin | PASS | 201; both appear in the account list. |
| 2 | List preferred Designers | Client | PASS | Only active, managed Designers are listed. |
| 3 | Request with a past start date | Client | PASS | 422 "Choose today or a later start date." (T0.4) |
| 4 | Request with category + scope | Client | PASS | 201, stage Submitted; a retry with the same request ID returns the same project. |
| 5 | Request with retired multi-select `service_types` | Client | FAIL (low), fixed | Was accepted and stored; now refused (422). See A-07. |
| 6 | Client opens Designer APIs (project, draft BOM) | Client | PASS | 403 for both. |
| 7 | Client → Admin message; Admin reply; Client sees reply | Client, Admin | PASS | Inbox, reply and unread count are correct. |
| 8 | Admin sees request, project and workflow history | Admin | PASS | Stage Submitted; allowed next steps are listed. |
| 9 | Admin dashboard Designer column for a pending request | Admin | FAIL (low), fixed | Showed the Admin's own name; now "Awaiting assignment". See A-06. |
| 10 | Assign Client and Designer | Admin | PASS | Stage moves to For design; the Designer gets a notification. |
| 11 | Data layout on an Electrical-only project | Designer | PASS | 422 "allows only these layouts: Lighting, Power." (T1.3) |
| 12 | Blank plan (10 m × 8 m, Power) | Designer | PASS | 201; the draft workspace opens without the detector. |
| 13 | Place two outlets and draw one wire, save draft | Designer | PASS | Hand-placed devices are saved and priced (S26). |
| 14 | Save draft "approved for layout" with only a relative wire height | Designer | FAIL (medium, latent) | 409 with a generic message. See A-03 and A-04. |
| 15 | Save canonical layout from the draft | Designer | FAIL | 409 `METRIC_INPUTS_UNRESOLVED`, generic message. The UI never calls this. See A-02. |
| 16 | Submit the draft | Designer | PASS | Stage For review. |
| 17 | Approve with an empty comment | Admin | PASS | 422 "Add a comment for the Designer." |
| 18 | Approve | Admin | PASS | Stage For client approval; the BOM is published to the Client at once. See A-05. |
| 19 | Publish approved BOM again | Admin | PASS | Captured items and totals; `incomplete` flag set. |
| 20 | Client opens publication | Client | PASS | Approved draft layout and BOM; the UI labels a partial total "Priced subtotal". |
| 21 | Estimate snapshot → "Approve & publish to client" | Admin, Designer | FAIL | Cannot be reached for a new project. See A-01 and A-02. |

**S26 (Designers add outlets): PASS.** Steps 13, 18 and 20 above show it through the
API. The frontend test "places a chosen device on canvas, exits placement on cancel and
saves without inventing routing" (`DemoInterpretationPage.test.jsx`) shows it in the UI.

## 2a. Browser walk of the signed-in screens (20 December 2026)

A second API (`127.0.0.1:8001`) and frontend (`127.0.0.1:5174`) ran against the empty
`ved_electrical_verify` database. A synthetic Admin was added directly; everything else
(Designer, Client, a submitted blank-plan draft with two outlets and one wire, a pending
request, a message) was created over HTTP. Each role signed in with a random test
password in the in-app browser. Afterwards every added row was deleted, so the test
preflight passes again. The development database was not touched.

| Screen | Role | Result |
|---|---|---|
| Sign-in (username, then password) | All | FAIL: bounces back to a "Welcome back" card (A-11, since fixed) |
| Admin dashboard: counts, next actions, pipeline, recent projects | Admin | PASS. Pending request shows "Awaiting assignment" (A-06). Activity log copy issues: A-13, A-15 (both since fixed) |
| Draft reviews: list, approve dialog, approve | Admin | PASS. The dialog shows ₱500.00 priced subtotal and "2 items without a price" (A-05). Plan named by id (A-13, since fixed) |
| Project page: stages, assignment, floors, plans | Admin, Designer | PASS |
| Client portal: project list, published estimate column | Client | PASS ("₱500.00 Partial estimate") |
| Published project: 2D layout, 3D view, approved BOM, budget comparison | Client | PASS, with A-12 (invisible zoom controls) and A-14 (BOM path labels), both since fixed |
| Plan workspace: canvas, BOM panel, submission status | Designer | PASS |

Devices without legend artwork draw as "?" boxes; the synthetic legends had no artwork,
so this is expected and not a finding.

## 3. Cost comparison (one fixed fixture)

The fixture has 3 devices (2 outlets, 1 switch) and 2 drawn paths of 14 m and 6 m. Path 1
is single-conductor THHN in PVC conduit; path 2 is a 2-core cable in EMT. All amounts are
in PHP.

| Path | Catalog prices only | Client item prices, 3 conductors | Client item prices, 4 conductors |
|---|---|---|---|
| Live planning BOM (`GET /bom`) | 280.00 (4 unpriced paths) | 1,316.00 | 1,484.00 |
| Item-price commit preview | — | 1,316.00 | 1,484.00 |
| Draft BOM CSV | 280.00 | 1,316.00 | 1,484.00 |
| Draft BOM XLSX | 280.00 | 1,316.00 | 1,484.00 |
| Saved estimate snapshot (`POST /estimates`) | — | **615.00** | — |
| Estimate CSV / XLSX | — | 615.00 / 615.00 | — |

Checks:

- **Every row's line total equals quantity × unit price.**
  - Draft BOM, 3 conductors: 60 + 2 × 90 + 14 × 25 + 6 × 25 + 42 × 12 + 6 × 12 = 1,316.
  - At 4 conductors the THHN line becomes 56 m × 12 = 672, giving 1,484.
  - Estimate: 2 × 90 + 60 + 5 m × 30 + 15 m × 15 = 615.
- **Within the draft BOM path, preview, live BOM and both exports agree at 3 and 4
  conductors.** T0.2's known gap "the item-price commit preview ignores the assumed
  conductor count" is already closed (the test
  `test_delivered_workbook_prices_exact_synthetic_devices_and_both_path_components` covers
  it for 3).
- **The estimate snapshot gives a different total for the same plan** (A-01). It costs
  one generated panel-to-device route (5 m) instead of the 20 m of drawn wiring. It also
  captures catalog prices for wire and conduit (15 and 30) while devices use the Client
  item prices (90 and 60).
- **PDF:** `frontend/src/features/estimation/pdfReportData.js` copies `line_total`,
  `totals` and `incomplete` from the API and does no arithmetic. PASS by code reading; no
  PDF was rendered.

## 4. Findings

Severity: **High** means it gives a wrong or unreachable result in a main flow.
**Medium** means it confuses or misleads a user, or is latent. **Low** means polish.

| ID | Sev. | Item | Finding | Repro | Owning files | Fix ticket |
|---|---|---|---|---|---|---|
| A-01 | High | S3 | Two Client publication paths give different totals for one plan. The approved draft BOM (1,316) costs the drawn wiring with Client prices. The estimate snapshot (615) costs one generated route and mixes Client device prices with catalog wire/conduit prices. The Admin project page offers both ("Publish approved BOM" and "Approve & publish to client"). | §3 fixture; publish each way. | `backend/app/services/estimate_service.py`, `backend/app/services/approved_bom_publication.py`, `frontend/src/features/admin/AdminProjectWorkflow.jsx` (now `features/projects/CostsTab.jsx`) | T0.2, after decision D1 |
| A-02 | High | S2 | The canonical-layout chain is orphaned. The workspace never sets "approved for layout" and never calls the layout save (`saveDemoLayout` has no caller). The layout editor, routing panels, 3D viewer page and estimate page need a saved layout, and are reachable only by URL or from each other. For any new project, the project page's "Overall cost estimation" button and the Admin's estimate-snapshot form are dead ends. The form tells the Admin "The Designer must save the layout, then generate an estimate", which the Designer cannot do. | New project → open "Overall cost estimation": "Save a current route against reviewed layouts…" with no way to do so. | `frontend/src/features/detection-review/DemoInterpretationPage.jsx`, `frontend/src/features/projects/ProjectDetailPage.jsx`, `frontend/src/features/estimation/EstimatePage.jsx`, `frontend/src/features/editor-2d/LayoutEditorPage.jsx`, `frontend/src/features/admin/AdminProjectWorkflow.jsx` (now `features/projects/CostsTab.jsx`) | T0.3, after decision D1 — **fixed 18 December 2026**: "Overall cost estimation" shows the approved BOM the Client sees (new read-only `GET /api/projects/{id}/approved-bom` for Admin and Designer) and the combined working BOM. The snapshot tools appear only for projects that already have snapshots or a saved canonical route. |
| A-03 | Medium (latent) | S2 | When saving a draft "approved for layout", the review save requires an absolute `elevation_meters` on every wire even when `height_above_floor_meters` is set. The later layout save accepts the relative height and the service-height default. It is unreachable today (A-02) but blocks any reconnection. | Save a review with `approved_for_layout: true` and a wire that has only a relative height → 409. | `backend/app/services/demo_interpretation_service.py` (review check ~line 278 vs layout check ~line 706) | T0.3 (with A-02) — **fixed 18 December 2026**: the review save accepts `height_above_floor_meters`; regression test in `test_demo_interpretation_api.py`. |
| A-04 | Medium | S1 | Known, fixable workspace errors show "VED could not complete this plan request. Please try again." instead of saying what to fix. Affected codes include `OBSERVED_WIRING_ELEVATION_REQUIRED`, `OBSERVED_WIRING_INCOMPLETE`, `METRIC_INPUTS_UNRESOLVED`, `WALL_DIMENSIONS_REQUIRED`, `SYMBOL_MAPPING_REQUIRED` and `CHECKLIST_PENDING`. | Steps 14 and 15 in §2. | `backend/app/api/routes/demo_interpretation.py` (`_error`) | T0.3 (workspace batch) — **fixed 18 December 2026**: every code the workspace can return now has its own message (`MESSAGES` in the route). `test_demo_interpretation_errors.py` fails if a newly raised public code has none. `WALL_DIMENSIONS_REQUIRED` and the two dataset-approver codes are no longer raised anywhere. |
| A-05 | Medium | S3, S10 | Approving a proposal publishes its BOM to the Client immediately, but the approve dialog shows no total and no "some items unpriced or unmeasured" warning. The probe published a BOM with two unpriced wiring rows (total 200.00, `incomplete`). The Client view does label it "Priced subtotal". | §2 steps 18–20. | `frontend/src/features/admin/AdminDraftReviews.jsx`, `backend/app/services/draft_approval_service.py` | T0.3 (Admin batch). **Fixed 19 December 2026:** the approve dialog shows the plan's priced subtotal from `GET /api/admin/draft-submissions/{review_id}/bom` and warns how many items are unpriced or not fully measured; approval is not blocked (D2). |
| A-06 | Low | S1 | For a pending Client request, the Admin dashboard's "Recent projects" table shows the reviewing Admin as the Designer, because the API's `designer_name` is the project owner. The project details table already shows "Awaiting assignment". | §2 step 9. | `frontend/src/features/admin/AdminDashboard.jsx` (~line 98) | T0.3 (Admin batch). **Fixed 19 December 2026:** the project API returns no `designer_name` while a request is `pending_admin`, and the dashboard shows "Awaiting assignment". |
| A-07 | Low | S14, S15 | New Client requests still accept the retired multi-select `service_types` (for example New construction + Renovation) next to the single category, and store it in `intake_details`. | §2 step 5. | `backend/app/schemas/project.py` (`require_service_selection`), `backend/app/services/client_intake_service.py` | T0.3 (intake batch). **Fixed 19 December 2026:** Admin create, Client requests and edits refuse `service_types` and `service_type` ("Service types are retired…"); new projects no longer store the key. Older projects still map through `from_legacy`. |
| A-08 | Low | S1 | After a Client price is assigned, BOM path rows keep the label "Reviewed wiring path — unresolved provenance; material unassigned" while showing a price. The CSV shows the product name. Whether the workspace table shows this label still needs a check in the UI. | §3 fixture, `GET /bom` item `name`. | `backend/app/services/draft_bom_service.py` | T0.3 (estimation batch). **Fixed 19 December 2026:** `planning_bom` drops "; material unassigned" from a path row once a catalog or Client product is assigned (`canonical_takeoff.label_assigned_paths`). The workspace table was checked in code: it shows "Wiring path …" plus the product name, not this label; the label reached the API `name`, and through it the CSV and approved-BOM specification column. |
| A-09 | Low | S1 | The landing page overstates current features: "routes every wire run", "Every outlet, switch and light the AI places" (AI placement is Phase 6), and "full cost estimate" (labor arrives in T3.4). It also uses "mtrs" for metres. | Open `/#/`. | `frontend/src/App.jsx` (landing copy) | T0.3 (copy batch). **Fixed 20 December 2026:** the hero, routing and feature copy now say the AI suggests devices for review, A* drafts wire runs for review, and the estimate is a materials cost (labor not included); `LandingPage.test.jsx` guards it. "mtrs" is kept: it is the app-wide display unit (`utils/displayUnits.js`). |
| A-10 | Low | S2 | No backend test walks the role flow over HTTP. No test calls `POST /api/client/projects`, `/api/admin/draft-submissions/{id}`, `/manual-floor-plans`, `/approved-bom` or `/api/client/projects/{id}/publication` by URL. | `grep` in `backend/tests`. | `backend/tests/` | T0.3 (add the audit probe as a test). **Fixed 20 December 2026:** `test_role_flow_http.py` walks the whole flow by URL. Each role signs in through `/api/auth/password-login` with its own session cookie (no user override). It covers the five URLs above plus account creation, messages, assignment, the blank plan, the draft save and submission, and the role refusals at each step. |
| A-11 | Medium | S1, S2 | Password sign-in bounces back to the sign-in page. After a correct password, `SignInPage` calls `session.retry()` and opens `#/app` at once. The protected page mounts while the session is still `unauthenticated` and redirects to `#/signin?reason=authentication-required`. The user then sees a "Welcome back → Open workspace" card and needs a second click. It happens for every role on every sign-in. | Sign in with username and password (browser walk, §2a). | `frontend/src/features/auth/SignInPage.jsx`, `frontend/src/features/auth/useAuthSession.js`, `frontend/src/features/auth/ProtectedAppPage.jsx` | T0.3 (sign-in batch). **Fixed 20 December 2026:** the password-login response is the current user, so `SignInPage` hands it to the session (`useAuthSession.signedIn`, which also cancels a restore still in flight) before opening `#/app`; no second `/me` round trip. `SignInPage.test.jsx` and `useAuthSession.test.jsx` fail on the old code. Checked in the in-app browser: Client and Designer open the workspace in one step. |
| A-12 | Low | S1 | On the Client's published layout, the 2D zoom controls (+, −, Fit sheet, Fit drawing) are near-white text (`rgb(230,234,240)`) on the white canvas card, so they are almost invisible. The Designer workspace shows them in dark text. | Client → View project → 2D layout. | `frontend/src/components/workspace.css` (`.btn-canvas-mini` takes the theme's text colour; `.demo-canvas-card` is always white) | T0.3 (client portal batch). **Fixed 20 December 2026:** the zoom bar carries the themed card surface (`.studio-preferences-root .demo-canvas-viewport-controls`), so it is light text on dark slate in the dark theme and dark text on white in the light theme. The Designer workbench keeps its own bar style. `workspaceCanvasControls.test.js` fails on the old CSS. Checked in the in-app browser in both themes. |
| A-13 | Low | S1 | A plan is named by its database id in Admin screens: the proposal review table and approve dialog say "Plan 12464", the activity log says "Saved plan 12464, review revision 1", and the Designer notification uses "Plan {id}". The project page names the same plan "Ground floor – Power layout" (T1.3 plan names). | Admin → Draft reviews; Admin dashboard → Workspace activity. | `frontend/src/features/admin/AdminDraftReviews.jsx` (lines 56, 63), `backend/app/services/draft_approval_service.py` (`listing`), `backend/app/services/demo_interpretation_service.py` (~line 452), `backend/app/services/designer_notifications.py` (~line 63) | T0.3 (Admin batch). **Fixed 20 December 2026:** the proposal listing returns `floor_plan_name`, and the review table and dialog show it (falling back to "Plan {id}" for an older response). New activity-log entries and the Designer's approval notification use the same name, from `plan_naming_service.shown_name`. Activity entries written before the fix keep their old wording. Covered by `test_role_flow_http.py` and `AdminDraftReviews.test.jsx`. The Designer's BOM panels (`BOMPanel.jsx`, `CompactBOMTable.jsx`) and two BOM missing-input messages in `draft_bom_service.py` still say "Plan {id}"; they belong with A-14 (since fixed). |
| A-14 | Low | S1, S11 | Path rows in the approved BOM show an internal id and raw precision to the Client: "Wire/cable — wiring path manual-wiring-0001", "9.6000 mtrs". The approve dialog counts the same path as two unpriced lines (wire and an unspecified path type). | Client → View project → Approved project BOM. | `backend/app/services/wiring_bom_components.py` (~line 74), `backend/app/services/draft_bom_service.py` (~line 119, and "Plan {id}" in the missing-input messages ~lines 566 and 580), the Client BOM table's quantity formatting; "Plan {id}" also appears in `frontend/src/features/estimation/BOMPanel.jsx` and `CompactBOMTable.jsx` | T0.3 (estimation batch). **Fixed 20 December 2026:** purchase lists (`bom_export.purchase_name`, used by the Client BOM and the CSV) name a path with no product "Wire/cable — product not chosen" or "Conduit — product not chosen". Internal path ids never reach the name or specification, and unchosen paths merge into one line per kind. The two lines are deliberate: wire and conduit are separate purchases on one path. The Client summary shows metres to two decimals, and the Client table also formats older captured documents; line totals still use the unrounded length. The Designer's planning BOM sources, its scale and drop warnings, and the draft wiring-type list name the plan (`shown_name`), and the Designer's BOM tables show that name. Publications captured before the fix keep their stored names. Covered by `test_client_bom_labels.py`, `test_role_flow_http.py`, `CompactBOMTable.test.jsx` and `ApprovedClientBOM.test.jsx`. |
| A-15 | Low | S1 | The first assignment of a Client request records `DESIGNER_ASSIGNMENT_CHANGED` for the previous owner, who is the reviewing Admin (intake makes the Admin the owner). The Admin's activity log then shows "Admin changed one of your project assignments…", text written for a Designer. | Admin assigns a pending request; Admin dashboard → Workspace activity. | `backend/app/services/client_workflow_service.py` (`allocate`, ~line 124) | T0.3 (Admin batch). **Fixed 20 December 2026:** `allocate` records `DESIGNER_ASSIGNMENT_CHANGED` only when the previous owner is a Designer, so the first assignment of a request leaves no Designer-directed text in the Admin's log. `PROJECT_ASSIGNED` still audits every assignment, and a real reassignment still tells the replaced Designer. Covered by `test_role_flow_http.py` (first assignment, then a reassignment away and back). Entries written before the fix stay in the log. |

Already tracked elsewhere and not repeated here: the flaky pricing test pair
(fixed 23 December 2026, `docs/AUDIT.md` §4) and the large-file splits (`docs/AUDIT.md` §5). Panel items that
are planned features rather than defects stay in their tickets. Examples: the Admin
assignment skips "For validation" (T3.1), and visitors get no explanation of the process
before signing in (T2.2).

## 5. Decisions

- **D1 — one Client cost path (A-01, A-02). Decided 18 December 2026: option 1.** The live workflow is draft workspace →
  Admin approval → approved BOM. The older canonical layout → route → estimate snapshot
  chain cannot be reached for new projects, and its total differs. Options:
  1. **Recommended:** make the approved BOM the only Client cost. Remove the
     estimate-snapshot form from the Admin page. Point "Overall cost estimation" at the
     combined approved/draft BOMs. Keep old snapshots readable.
  2. Reconnect the chain: add "approve for layout" to the workspace, fix A-03, and make
     the estimate capture the drawn wiring and Client prices.

  Option 2 is larger and duplicates what the BOM already does. AGENTS.md §7 still
  describes canonical geometry as the source for routing and costing, so option 1 needs
  that section and `docs/FEATURES.md` updated in the same change.
- **D2 — publishing a partly priced BOM (A-05). Settled 19 December 2026: warn, never block.** Should approval be blocked while items
  are unpriced or unmeasured, or only warned about? Recommended: warn and show the priced
  subtotal in the approve dialog, since the Client view already labels it.

## 6. Not covered

- **Signed-in screens in the browser.** Walked on 20 December 2026 (§2a). PDF export
  downloads, the Admin's pending-request endorsement form and the Designer's drawing tools
  were not clicked.
- **Detector upload path** (YOLO processing) inside the role flow. The blank-plan path
  was used instead. Detection quality is tracked in `SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.
- **Roll-packaged wire** (purchase rounding across plans in the published summary), multi-
  floor projects and PDF rendering: NOT TESTED.
- **S2 "errors found during the demonstration."** The panel list names no specific bugs.
  Any bugs remembered from the demo should be added here before T0.3 starts.

## 7. Acceptance criteria (T0.1)

| Criterion | Status |
|---|---|
| Every role's flow covered | PASS through the API for Admin, Designer and Client (§2). Browser coverage: public pages only (§6). |
| Cost comparison recorded | PASS (§3) |
| Every defect mapped to a ticket | PASS (§4) |
| The user approves the list before fixes start | PASS (18 December 2026) |
