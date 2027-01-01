# Panel Revisions Plan

The thesis panel's revision list has 23 manuscript items (M1–M23) and 27 system items
(S1–S27). This document turns every item into a ticket.

**Status on 1 January 2027:** T0.1–T0.4, T1.1–T1.4, T2.1–T2.4, T3.1–T3.4, T4.1–T4.2,
T5.1–T5.2 and T6.1–T6.3 are done. T6.4 (room templates) is planned. 37 placement rules are
saved as "Reference" since 31 December 2026, and VED still has to confirm them (Q1). Each
ticket below says when it was done.

The source list is the panel's Revisions List Form (kept locally as
`docs/VED-Revisions-List.pdf`, not committed because it names the team and adviser).

## 1. Decisions already made (10 December 2026)

| Panel item | Decision |
|---|---|
| S8 Client sign-up with Google | A new Google sign-in creates a **pending** Client account; the Admin activates it. |
| S9 Client chooses a Designer | The Client picks from VED's Designers as a **request**; the Admin confirms or changes it. |
| S10–S12 Client approval, proof of agreement | After the Admin publishes, the Client approves or rejects; the decision is stored with identity and time as proof of agreement. |
| S22–S24 Labor cost and markup | The Admin sets labor rate and markup in database settings and applies them when finalizing a won bid. The material estimate stays separate. |
| S25, S27 AI placement | VED supplies placement rules, stored as Admin settings. AI placements are proposals a Designer must accept. |
| S1–S3 UI/UX, demo bugs, cost estimate | Start with our own end-to-end audit, then fix what it finds. |

Rules these decisions changed: `AGENTS.md` §23 (Google sign-up requests in T2.1, Client
decisions in T4.1).
Still open: manuscript Chapter 1 scope (paragraph 123 of the 4 November revision) excludes
labor; R2 updates it.

## 2. Constraints for every ticket

- **No migrations.** New data goes in new tables (created by `python -m app.core.schema`)
  or new keys in existing JSON documents (`project_assignments.intake_details`,
  `application_defaults.document`). `projects.status` has a database CHECK constraint, so
  new workflow stages are not stored there.
- Prices and rates come from the database; the backend computes every total.
- No invented electrical rules: placement rules come from VED (T6).
- AI output stays a proposal until a Designer accepts it.
- Backend tests run only through `scripts/run_isolated_backend_tests.py`.
- Each ticket reports its acceptance criteria as PASS / FAIL / NOT TESTED / BLOCKED.

## 3. Coverage

| Item | Ticket | Item | Ticket |
|---|---|---|---|
| M1 New title | R1 | S1 UI/UX | T0.1, T0.3 |
| M2 Title-page spacing | R1 | S2 Demo bugs | T0.1, T0.3 |
| M3 Remove personal-communication citations | R1 | S3 Cost estimation | T0.1, T0.2 |
| M4 Verify flagged citations | R1 | S4 Project statuses | T1.1 |
| M5 Move three-role workflow paragraph to Scope | R2 | S5 Messaging with availability | T5.1, T5.2 |
| M6 SOP as "how" questions | R2 | S6 Block past dates | T0.4, T5.2 |
| M7 Client view in SOP 3 | R2 | S7 Whole initial process on client side | T2.2 |
| M8 Shorten last SOP paragraph | R2 | S8 Google sign-up | T2.1 |
| M9 Move Specific Objective 3 to Methodology | R2 | S9 Client chooses Designer | T2.3 |
| M10 Prioritize client data gathering | R3 | S10 Client approve/reject | T4.1, T4.2 |
| M11 Participants; client survey report in Appendices | R3 | S11 Pricing from client view | T4.2 |
| M12 Admin's module in the framework | R5 | S12 Proof of agreement; explain process | T2.2, T4.1 |
| M13 Time and Place per Gantt; wording | R3 | S13 Quotations before budget/Designer | T3.3 |
| M14 DepEd Order No. 01 s. 2023 relevance | R4 | S14 Three services × Data/Electrical/CCTV | T1.2 |
| M15 Six sprint boards; deliverables per sprint | R3 | S15 New Construction disables others | T1.2 |
| M16 Agile phase names | R3 | S16 Floor-plan and charges modal | T2.4 |
| M17 Interviewees by position | R3 | S17 Uploads per layout type; "All" = 3 files | T1.3, T2.4 |
| M18 Product Backlog | R3 | S18 Plan name bound to floors | T1.3 |
| M19 Electricians in Table 4 | R3 | S19 Admin validates required fields | T3.1 |
| M20 ERD in Appendices | R5 | S20 Real VED Designers | T2.3 |
| M21 Context Diagram with three entities | R5 | S21 Admin schedules site visit | T3.2 |
| M22 DFD clean-up; Level 2 label | R5 | S22 Finalize cost, add labor after bid | T3.4 |
| M23 Spacing throughout | R1 | S23 Labor and markup settings | T1.4, T3.4 |
| | | S24 Labor in all projects | T3.4 |
| | | S25 AI places outlets and lighting | T6.1, T6.2 |
| | | S26 Designers add outlets | T0.1 (check), T6.3 |
| | | S27 AI suggestion on placement | T6.3 |

## 4. Tickets

### Phase 0 — Audit and quick fixes

**T0.1 End-to-end audit** (S1–S3, S26) — **done 18 December 2026** (`docs/audits/PANEL_REVISION_AUDIT.md`, approved; D1: the approved BOM is the only Client cost)
- Walk Client request → Admin validation and assignment → Designer upload, review, routing
  and estimate → Admin publish → Client view, for each role.
- Compare one fixed fixture's totals across the planning BOM
  (`backend/app/services/draft_bom_service.py`), the captured estimate
  (`backend/app/services/estimate_service.py`) and the PDF/CSV/XLSX exports.
- Confirm S26: Designers can already place devices manually
  (`frontend/src/features/detection-review/PlanEditorPage.jsx`).
- Output: `docs/audits/PANEL_REVISION_AUDIT.md` with steps, pass/fail, repro, severity,
  owning file and proposed fix ticket.
- Acceptance: every role's flow covered; cost comparison recorded; every defect mapped to
  a ticket; the user approves the list before fixes start.

**T0.2 Cost-estimation fixes** (S3) — depends on T0.1; **done 18 December 2026** (A-01: estimate-snapshot publication retired; preview = BOM = CSV = XLSX at 3 and 4 conductors, tested)
- Close the known gap: the item-price commit preview ignores the assumed conductor count
  (the old review and pricing audit (in Git history), follow-up B), plus cost defects from T0.1.
- Acceptance: preview equals the committed estimate with conductor counts 3 and 4;
  `line_total = quantity × captured_unit_price` on every export; regression tests added.

**T0.3 Bug and UI/UX fix batches** (S1, S2) — depends on T0.1; **closed 21 December 2026** (A-02 to A-15)
- One small ticket per audit cluster (sign-in, intake, editor, client portal …).
- Done 18 December 2026: A-02 (the overall estimate page shows the approved BOM and the
  combined working BOM; no snapshot dead end for new projects) and A-03 (layout approval
  accepts a wire's height above the floor).
- Done 18 December 2026: A-04 (workspace errors say what to fix instead of "please try again").
- Done 19 December 2026: A-05 (the approve dialog shows the priced subtotal and warns about unpriced or unmeasured items; decision D2: warn, never block).
- Done 19 December 2026: A-06 (a pending Client request names no Designer; the Admin dashboard shows "Awaiting assignment").
- Done 19 December 2026: A-07 (no write accepts the retired multi-select `service_types` or the single `service_type`; new projects no longer store them, older ones still read).
- Done 19 December 2026: A-08 (a priced wiring path no longer says "material unassigned" in the BOM, CSV or the Client's approved BOM).
- Done 20 December 2026: A-09 (landing page copy: devices are suggested for review, routing drafts runs, the estimate covers materials only).
- Done 20 December 2026: A-10 (`test_role_flow_http.py` drives the Client → Admin → Designer → Admin → Client flow by URL, each role signed in by password).
- 20 December 2026: a browser walk of the signed-in screens (audit §2a) added A-11 to A-15. Done: A-11 (a password sign-in opens the workspace at once instead of bouncing back to a "Welcome back" card).
- Done 20 December 2026: A-12 (the Client's 2D zoom controls are readable in both themes).
- Done 20 December 2026: A-13 (Admin proposal reviews, new activity entries and Designer approval notices name a plan, not its database id).
- Done 20 December 2026: A-14 (Client BOM path rows name the missing wire or conduit product instead of an internal path id, metres show two decimals, and the Designer's BOM names plans).
- Done 20 December 2026: A-15 (the first assignment of a Client request no longer sends the reviewing Admin a notice meant for a replaced Designer). All browser-walk items A-11 to A-15 are fixed.
- **Closed 21 December 2026.** The user reported no further panel-demo bugs (step C), so T0.3 ends at A-15.
- Acceptance: each defect reproduced by a test, then fixed; lint, frontend tests, build
  and backend tests pass at or above the baseline.

**T0.4 Block past dates** (S6) — **done 16 December 2026**
- `frontend/src/features/projects/RequestFields.jsx`: `min` = today.
- `backend/app/schemas/project.py`: replace `ge=date(1000,1,1)` with a today-or-later
  check on write.
- Acceptance: yesterday → 422; today → accepted; past days disabled in the picker; stored
  older dates still load.

### Phase 1 — Data foundations

**T1.1 Project workflow stages** (S4) — **done 16 December 2026**
- New table `project_workflow_events` (`project_id`, `stage`, `actor_user_id`, `note`,
  `created_at`); the latest row is the current stage.
- New `backend/app/services/project_workflow_service.py` with an allowed-transition map.
  Stages: `submitted`, `for_validation`, `returned_to_client`, `site_visit_scheduled`,
  `for_quotation`, `for_design`, `for_review` (draft submitted), `for_approval`
  (published, awaiting Client), `client_approved`, `client_rejected`, `bid_finalized`,
  `in_progress`, `completed`.
- Existing events emit transitions: `backend/app/services/draft_approval_service.py`
  (draft submitted/approved/returned) and publication in
  `backend/app/services/client_workflow_service.py`.
- Projects with no events derive their stage from current signals (intake status,
  drafts, publication).
- Acceptance: illegal transition → 409; stage shown in Admin, Designer and Client tables
  (`frontend/src/features/projects/ClientHome.jsx`); history in time order.

**T1.2 Service taxonomy** (S14, S15) — **done 16 December 2026**
- `intake_details` gains `service_category` (`new_construction`, `renovation`,
  `maintenance_repair`) and `service_scopes` (any of `data`, `electrical`, `cctv`).
  "Other" and `other_service_description` are removed from new writes.
- Files: `backend/app/schemas/project.py`, `backend/app/services/client_intake_service.py`,
  `frontend/src/features/projects/projectIntake.js`.
- A read adapter maps old `service_types` values so existing projects still display.
- Acceptance: choosing New Construction disables the other categories in the UI and the
  backend rejects the combination (422); at least one scope required; no "Other".

**T1.3 Layout types per scope; floor-bound plan names** (S17, S18) — **done 16 December 2026**
- The backend computes allowed layout types from scopes (Electrical → lighting and power;
  Data → data; CCTV per open question Q5).
- `backend/app/services/plan_naming_service.py` names each plan from its project floor and
  layout type; renaming the floor renames plans that still use the generated name.
- Acceptance: allowed types come from the backend; plan names follow floor renames.

**T1.4 Settings for labor, markup and placement rules** (S23, S25 setup) — **done 17 December 2026**
- `labor_rate`, `labor_basis` and `markup_percent` added to `Defaults` in
  `backend/app/services/application_defaults_service.py`. `save()` resets omitted fields, so
  the new fields must be preserved or always sent (`AdminDefaults.jsx`, `AdminWiringPairs.jsx`).
- New versioned table `placement_rule_sets` (`version`, `rules` JSON, `created_by`,
  `created_at`, `active`).
- Acceptance: Admin-only (403 otherwise); revision conflict → 409; saving one field keeps
  the others; no hard-coded values.

### Phase 2 — Client onboarding and intake

**T2.1 Pending Google sign-up** (S8) — **done 17 December 2026**
- New table `account_signup_requests` (`provider`, `subject`, `email`, `name`, `status`
  pending/activated/rejected, `user_id`, `reviewed_by`, `reviewed_at`).
- `resolve_external_user` in `backend/app/services/authentication.py` records or refreshes
  a request for an unknown identity and returns `ACCOUNT_PENDING_ACTIVATION` (no session).
  Matching uses provider + subject only, never email.
- Admin activates or rejects in `frontend/src/features/admin/NewAccounts.jsx` (since U9); activation
  creates the CLIENT user, `LinkedIdentity` and `AccountAccess`.
- Update `AGENTS.md` §23 and the sign-in page text (`SignInPage.jsx`).
- Acceptance: unknown Google user sees a pending message; after activation sign-in works
  as CLIENT; rejected stays blocked; repeat sign-ins create no duplicate request.

**T2.2 Guided client process and agreement to terms** (S7, S12) — needs T4.1's table;
**done 22 December 2026**
- `ClientPortal.jsx` flow: process explanation (steps, assets, charges) → acknowledgement
  → project request → uploads.
- The acknowledgement is a `client_decisions` row (subject `process_terms`, with the terms
  version).
- Acceptance: a request is blocked until the current terms version is acknowledged.
- User decisions, 22 December 2026: while no Admin has saved a text, requests are allowed
  and there is nothing to agree to; the editor starts from a draft that only describes the
  app's steps, for VED to review; a returned request needs a new agreement only when the
  text changed since.
- Built: the append-only `process_terms` table and `process_terms_service.py`,
  `GET /api/client/process-terms`, `GET`/`POST /api/admin/process-terms`, and `terms_version`
  on the request. The agreement is stored in the same transaction as the request and never
  moves the workflow stage. A missing or old version answers 409 `TERMS_NOT_AGREED`; the page
  then shows the new text and keeps what was typed. Charges still come from
  `GET /api/client/upload-rules`. The Admin edits the text in `AdminProcessTerms.jsx`; staff
  see the agreement and its exact text in "Client decisions". Adding files to a request that
  was already sent, and projects an Admin creates, need no agreement. Covered by
  `test_process_terms_http.py`, `ClientRequestPage.test.jsx`, `ClientProjectPage.test.jsx`,
  `AdminProcessTerms.test.jsx` and `HistoryTab.test.jsx`.

**T2.3 Designer request** (S9, S20) — **done 21 December 2026**
- `GET /api/client/designers` lists active Designers (names only). The Client's choice is
  stored as `preferred_designer_id` (existing) and shown as a request.
- `allocate` in `backend/app/services/client_workflow_service.py` confirms or changes it;
  both choices are recorded as workflow events.
- S20 is data entry: the Admin creates accounts for VED's actual Designers.
- Acceptance: disabled or unknown Designers can't be chosen; the Admin's final choice is
  visible to the Client.
- **Done 21 December 2026.** Removed, disabled, unknown and non-Designer ids are refused
  (422). The submission event names the requested Designer (or "no Designer preference"),
  and the first assignment's event says whether the Admin confirmed it or assigned someone
  else. `GET /api/client/projects` returns `requested_designer_name` and
  `assigned_designer_name`, and the Client's project table shows them. S20 needs no code:
  the Admin creates VED's Designer accounts in Accounts. Covered by
  `test_designer_request_http.py` and `clientSteps.test.js`.

**T2.4 Floor-plan rules, extra-charges modal, layout uploads** (S16, S17) — depends on T1.3; **done 21 December 2026**
- A modal lists which floor plans and categories can be added, with any extra charges read
  from settings.
- `backend/app/services/client_intake_service.py` `upload` and
  `frontend/src/features/projects/ClientRequestPage.jsx`: disallowed layout types →
  422; "All" needs exactly three files (lighting, power, data) for one floor, saved
  together or not at all.
- Acceptance: each rule has a test; a failed upload leaves no partial floor.
- Decisions 21 December 2026: the one-file, several-layout upload stays alongside "All";
  the notice shows Clients the extra-charge percentage (that one bid rate only; labor rate
  and markup stay Admin-only). Split into T2.4a (uploads) and T2.4b (notice).
- **T2.4a done 21 December 2026.** `POST /api/client/projects/{id}/floor-plans/all` takes
  `lighting_file`, `power_file` and `data_file` and saves them on one floor through
  `floor_plan_storage.store_floor_plan_uploads`, which validates every file first, commits
  once, and on any failure rolls back (including a new floor) and removes every original it
  wrote. Fewer than three files, or a scope without all three layouts, gets 422. The Client
  form offers "All layouts" only when the scope allows all three. Covered by
  `test_floor_plan_rules_http.py` and `ClientRequestPage.test.jsx`.
- **T2.4b done 21 December 2026.** The Client upload dialog shows "What you can add": file
  types, the project's allowed layout types (CCTV uses the Data layout), the "All layouts"
  rule when it applies, optional plans for maintenance or repair, and the extra charge.
  `GET /api/client/upload-rules` (Client only) returns just `extra_charge_percent` from the
  Admin settings; labor rate and markup stay Admin-only. A failed rules request changes only
  the notice. T2.4 is complete.

### Phase 3 — Admin workflow

**T3.1 Admin validation of required fields** (S19) — depends on T1.1; **done 21 December 2026**
- Admin checklist on the request with Validate or Return-with-notes; both record events.
- Acceptance: missing required fields block Validate; Return reopens editing for the
  Client only.
- Split 21 December 2026 into T3.1a (checklist, Validate, Return) and T3.1b (the Client
  edits a returned request and sends it again).
- **T3.1a done 21 December 2026.** `intake_validation_service.checklist` lists the request's
  required fields (the fields a Client request already requires, plus floor-plan files
  when marked available now). Moving to `for_validation` (now labelled "Validated") is
  refused with 422 and the missing labels while any item is missing; `returned_to_client`
  needs a note (422). Both record an activity entry. The workflow summary carries the
  checklist in the intake stages; the Client project list shows the return note. Covered
  by `test_intake_validation_http.py`, `ProjectDetailPage.test.jsx` and
  `clientSteps.test.js`.
- **T3.1b done 21 December 2026.** `GET /api/client/projects/{id}/request` returns the
  request's details, the return note and `editable`; `PUT` on the same path (Client only)
  saves the edit when the request is returned and still pending, otherwise 409. Saving
  records `submitted` and CLIENT_REQUEST_RESUBMITTED. A changed start date must be today
  or later. The Client portal offers "Edit request" on a returned row. T3.1 is complete.
  Known limit (as with the Admin project editor): narrowing the scopes does not re-check
  layout types of plans already uploaded.

**T3.2 Site visits** (S21, S6) — depends on T1.1; **done 21 December 2026**
- New table `site_visits` (`project_id`, `scheduled_start`, `scheduled_end`, `status`,
  `notes`, `scheduled_by`).
- Visits must be in the future and, since T5.2, inside the Client's upcoming free times.
  A configurable gate keeps the quotation/estimate unpublished until a visit is completed.
- Acceptance: past time → 422; the gate is enforced when enabled.
- Split 21 December 2026 into T3.2a (visits) and T3.2b (the publication gate).
- **T3.2a done 21 December 2026.** New `site_visits` table (also `updated_by`,
  `created_at`, `updated_at`), `site_visit_service.py` and
  `/api/projects/{id}/site-visits` (GET, POST; PATCH `/{visit_id}`) for the Admin and the
  assigned Designer. A past start or an end not after the start → 422; completed only once
  started and only from scheduled, cancelled only from scheduled (otherwise 409).
  Scheduling records `site_visit_scheduled` when the current stage allows it. Activity:
  SITE_VISIT_SCHEDULED, SITE_VISIT_COMPLETED, SITE_VISIT_CANCELLED. Client rows carry
  `next_site_visit`. Covered by `test_site_visits_http.py`, `VisitsTab.test.jsx` and
  `clientSteps.test.js`. The limit to the Client's free
  times came with T5.2.
- **T3.2b done 21 December 2026.** Application default
  `require_site_visit_before_publication` (Admin settings section "6. Client
  publication"). On by default, per Q3 (user decision 21 December 2026); an Admin can
  turn it off. When on, `site_visit_service.require_completed_visit` blocks
  draft approval (`draft_approval_service.decide`) and approved-BOM publication
  (`approved_bom_publication.publish`) with 409 until a visit is completed. The republish
  that follows returning a proposal skips the gate, since it only withdraws a plan.
  Covered by `test_role_flow_http.py` and `AdminDefaults.test.jsx`.

**T3.3 Quotations** (S13) — **done 21 December 2026**
- New table `project_quotations` (`project_id`, `version`, `scope_summary`, `amount`,
  `currency`, `valid_until`, `created_by`, `published_at`). Exact meaning per Q2.
- Acceptance: versioned (an edit creates a new version); can be created before budget and
  Designer assignment; the Client sees published versions only.
- Meaning settled with the user 21 December 2026 (refines Q2; S13 asks for quotations
  "when the Client visits or talks with VED, before … the budget or Designer"): the Admin
  writes early quotations by hand; when T3.4 finalizes the bid, its estimate-based total
  becomes a new version with `source` = the finalization. Quotations aren't gated by the
  site-visit setting. Client acceptance stays with T4.1.
- **T3.3 done 21 December 2026.** New `project_quotations` table (also `source`,
  `created_at`, `published_by`; unique `project_id` + `version`), `quotation_service.py`,
  `/api/projects/{id}/quotations` (GET for the Admin and the assigned Designer; POST and
  POST `/{quotation_id}/publish` for the Admin) and `GET /api/client/projects/{id}/quotations`
  (published versions of the Client's own project). Validation: amount > 0, a scope
  summary, a three-letter currency, a validity date from today on (422); publishing twice
  → 409; publishing an expired version → 422. Publishing records `for_quotation` where
  the workflow allows it. Activity: QUOTATION_CREATED, QUOTATION_PUBLISHED. Client rows
  carry `latest_quotation`. Covered by `test_quotations_http.py`,
  `CostsTab.test.jsx` and `clientSteps.test.js`.

**T3.4 Bid finalization with labor and markup** (S22–S24) — depends on T1.4; **done 22 December 2026**
- New table `project_bid_finalizations` (`project_id`, `estimate_id`, `material_total`,
  captured `labor_rate`/`labor_basis`/`labor_amount`, `markup_percent`, `markup_amount`,
  `grand_total`, `finalized_by`, `finalized_at`). `estimates` and `estimate_items` stay
  unchanged.
- Labor and markup appear in `frontend/src/features/estimation/EstimateDocument.js`,
  `backend/app/services/bom_export.py` and `backend/app/services/bom_spreadsheet.py`.
  Unfinalized projects can show a labelled, non-binding labor preview.
- Acceptance: totals computed on the server; later settings changes don't alter past
  finalizations; Admin-only, and only for an approved estimate.
- Also (T3.3 decision): finalizing saves the grand total as a new `project_quotations`
  version with `source` = `bid_finalization`.
- Split 22 December 2026 into T3.4a (finalization) and T3.4b (labor and markup in the
  estimate document, BOM export and spreadsheet, plus the non-binding labor preview).
  User decisions, 21 December 2026: an approved BOM with unpriced or unmeasured rows
  can't be finalized; any project with an Admin-approved BOM can be (no wait for T4.1).
- **T3.4a done 22 December 2026.** New `project_bid_finalizations` table (`estimate_id` is
  `publication_id`, the approved BOM's publication; also `currency`, the extra-charge
  percent and amount, `subtotal` and `quotation_id`), `bid_finalization_service.py` and
  `/api/projects/{id}/bid-finalizations` (GET, POST; Admin only). Order: materials +
  extra % of materials + labor rate × the floor area the Admin enters, then markup % on
  that subtotal, each rounded to the cent. Refused (422) without an approved BOM, with an
  incomplete or mixed-currency BOM, a rate not set, or an area ≤ 0. Each finalization adds
  an unpublished quotation version (`source` = `bid_finalization`) and records
  BID_FINALIZED; the stage moves to `bid_finalized` where the workflow allows it. Covered by
  `test_bid_finalization_http.py` and `CostsTab.test.jsx`.
- **T3.4b done 22 December 2026.** `bid_finalization_service.summary` and
  `GET /api/projects/{id}/bid-summary` (Admin, assigned Designer) and
  `GET /api/client/projects/{id}/bid-summary`. The Admin gets the latest finalization with
  rates, or, before finalizing, a non-binding preview of the current rates; the Designer gets the
  amounts; the Client gets the amounts once that finalization's quotation version is
  published (user decision, 22 December 2026: the labor rate, floor area and percentages
  stay Admin-only). `bom_export.bid_notes` adds the rows to the project-wide BOM CSV/XLSX
  (`bom_export.py`, `bom_spreadsheet.py` via `planning_csv`); `bidLines.js` feeds
  `EstimateDocument.js` (cost-estimate PDF) and `ApprovedClientBOM.jsx`. Covered by
  `test_bid_finalization_http.py`, `test_bid_export_notes.py`, `bidLines.test.js` and
  `ApprovedClientBOM.test.jsx`. T3.4 is complete.
- **Fixed after review, 22 December 2026** (AUDIT.md B7): final-bid quotation text exposed the
  Admin-only rates; publishing it skipped the site-visit gate; a bid outlived the approved BOM
  it was made from; and the Client lost a published bid when a newer one was unpublished.

### Phase 4 — Client approval and agreement

**T4.1 Client decisions** (S10, S12) — **done 22 December 2026**
- New table `client_decisions` (`project_id`, `subject_type` quotation / budget /
  publication / finalization / process_terms, `subject_id`, `subject_version`, `decision`,
  `reason`, `decided_by`, `decided_at`).
- `POST /api/projects/{project_id}/client-decisions`, allowed only on Admin-published
  subjects; decisions are immutable. Update `AGENTS.md` §23 for the Client role.
- Acceptance: a second decision on the same version → 409; rejecting requires a reason;
  decisions move the workflow stage; the Admin sees who decided and when.
- User decisions, 22 December 2026: the Client decides on the published plan with its BOM
  (which covers the budget) and on each quotation, including the final bid, so there are no
  separate budget or finalization subjects. An early quotation's acceptance is recorded
  only. Accepting the final bid keeps "Bid finalized"; the Admin moves it to "In progress",
  which is refused before that acceptance. A newer bid needs a new acceptance, and the
  accepted one stays the agreed price until then.
- Built: `client_decision_service.py`, `GET`/`POST /api/projects/{id}/client-decisions`,
  a `decision` on the Client's quotations and publication, and `HistoryTab.jsx`
  on the project page. A unique key refuses simultaneous second decisions. `process_terms`
  was added by T2.2. Covered by `test_client_decisions_http.py`, `test_role_flow_http.py` and
  `HistoryTab.test.jsx`.

**T4.2 Client pricing view** (S10, S11) — depends on T4.1; **done 22 December 2026**
- Quick check-and-approve cards in `ClientPortal.jsx` / `ApprovedClientBOM.jsx`: quotation,
  budget against estimate, floor plans and finalized total, all from the backend.
- Acceptance: approve with one confirm step; no Designer drafts visible; the PDF shows the
  decision.
- Built in the Client portal only (`ClientDecision.jsx` since U8), with one card for the plan, its
  costs and the budget, and one for the newest quotation or final bid. The Client's quotations
  and publication now carry `can_decide` (and quotations a `closed_reason`) from the same rules
  that refuse a decision. The bid summary and the staff's approved BOM carry the `decision`,
  which both PDFs print. A project with only an early quotation can now be opened. Covered by
  `test_client_decisions_http.py`, `test_role_flow_http.py`, `ClientDecision.test.jsx`,
  `ClientProjectPage.test.jsx`, `clientSteps.test.js` and `EstimateDocument.test.js`.

### Phase 5 — Messaging and availability

**T5.1 Project messaging** (S5) — **done 22 December 2026**
- New table `project_messages` (`project_id`, `sender_user_id`, `body`, `created_at`,
  `read_at`); participants per Q9. The existing `ContactMessage` inbox stays as is.
- Acceptance: only project participants can read or post; unread counts in notifications.
- Changed from the plan: a second table, `project_message_reads` (`project_id`, `user_id`,
  `last_read_message_id`, `read_at`), replaces `read_at` on the message. A project has three
  or more readers, because every Admin takes part, so one time per message could not say who
  read it.
- User decision, 22 December 2026: every role gets the bell. Clients and Admins see unread
  project messages in it; Designers get a third tab beside System and Comments.
- Built: `project_message_service.py` and `project_message_repository.py`, whose
  `visible_projects()` is the one access rule for reading, posting and counting; `GET`/`POST
  /api/projects/{id}/messages`, `GET /api/notifications/messages` and `POST
  /api/notifications/messages/read`. Anyone else gets 404. A reassigned Designer loses access
  at once, and the new one can read the history. Messages are plain text up to 2,000
  characters and can't be edited or deleted; a `request_id` stops a double click from posting
  twice. The activity log records that a message was sent, never its text. On the page, one
  60-second poll in `ProjectMessagesProvider.jsx` feeds the bell, the project buttons and the
  dialog. Covered by `test_project_messages_http.py` and `projectMessages.test.jsx`.

**T5.2 Client availability** (S5, S6) — **done 23 December 2026**
- New table `client_availability_slots` (`client_user_id`, `project_id`, `starts_at`,
  `ends_at`); a modal shows them to the Admin and Designer.
- Acceptance: past or overlapping slots → 422; site visits offer only times inside slots.
- User decision, 23 December 2026: while the Client has no upcoming times, a visit can be
  booked for any future time, and the page says so. Always requiring a time could leave a
  project stuck, because publishing needs a completed visit (T3.2b).
- Built: `client_availability_service.py` and `GET`/`POST /api/projects/{id}/availability`,
  `DELETE …/{slot_id}`. Only the project's own Client writes; the Admin and the assigned
  Designer read; everyone else gets 404. `site_visit_service.schedule` refuses a visit
  outside the times with 422.
- Rules: a visit must fit completely, and times that touch count as one. A time is 30 minutes
  to 24 hours long, ends within a year, and a project has up to 30 upcoming ones (constants in
  the service). Times are local without a zone, like site visits. Slots and visits share the
  project lock, so two saves at once can't overlap or leave a new visit in a removed time. A
  time that a booked visit relies on can't be removed (409) until the visit is cancelled.
- Limits: times are per project, so a Client may give the same hour to two projects. There is
  no editing (remove and add again), repeating time, email or calendar link. A visit booked
  before the Client gave times stays booked. If the project moves to another Client, the
  earlier Client's times stop counting.
- Pages: `ClientAvailability.jsx` (the dialog for all roles) and `VisitsTab.jsx`. Covered
  by `test_client_availability_http.py`, `ClientAvailability.test.jsx` and
  `VisitsTab.test.jsx`.

### Phase 6 — AI placement proposals

**T6.1 Placement-rule editor** (S25) — depends on T1.4; Q1 is answered (§5), VED confirms the rule values; **done 27 December 2026**
- Settings → Placement rules: list, add, change and remove rules, with the source and
  "reference" or "confirmed", and every earlier version to read.
- Four kinds of rule, checked on the server (`placement_rule_kinds.py`): a number per room, one
  per so many square meters, along the walls at a set distance, and beside each door.
- Nothing is seeded and no number is suggested. VED has to enter the rules.
- Acceptance: activating a new version leaves earlier proposals unchanged.

**T6.2 Placement proposal service** (S25) — depends on T6.1; **done 27 December 2026**
- New `backend/app/services/placement_proposals.py`, following
  `backend/app/routing/draft_wiring.py`: returns `proposed_symbols` with `manual-` ids and
  disposition `unresolved`. Accepting turns a proposal into a manual symbol; rejecting
  removes it.
- Acceptance: unresolved proposals block completing review (`REVIEW_HAS_UNRESOLVED_TARGETS`);
  each proposal names the rule that produced it; no walls or rooms → 422.
- Proposals are kept in their own list, `proposed_symbols`, beside `symbols`. The material list,
  the wiring, the 3D view and the Client's plan read `symbols` only, so none of them can count a
  proposal. An Admin does not receive them.
- Q1 also names room templates: see T6.4.

**T6.3 Suggestion when a device is placed** (S26, S27) — depends on T6.1; **done 27 December 2026**
- After `onPlaceDevice` in `PlanEditorPage.jsx`, show a non-blocking hint from a
  read-only suggestion endpoint.
- Acceptance: hints only show rule text from the database.
- The hint is in the placed device's card, in 2D and in 3D. It shows the active rules about that
  device in the room it is in, and nothing when there are none or the server does not answer.

**T6.4 Room templates** (Q1) — depends on T6.2 and on the furniture suggestions in the scan, because both change the plan editor; **planned 1 January 2027, not started**
- Why: on an empty plan, "Draw a room" gives only an outline with a name. The walls, the door and the
  window are drawn one by one. Q1 says that the Designer can also pick a room template.
- "Draw a room" in the tool bar opens a list: "Draw your own", and ready rooms, each with a small
  picture and its size.
  - Home: Bedroom, Master bedroom, Living room, Dining room, Kitchen, Toilet and bath, Laundry, Garage.
  - Work and school: Office, Meeting room, Classroom, Clinic, Lobby, Hallway, Storage, Electrical room.
- The Designer can type another width and length first. The room follows the pointer in its real size,
  R turns it, a click places it and Esc puts it back, as with furniture.
- A placed room has four walls, a name, its door and usually a window. They are normal parts of the
  plan, so each one can be changed, moved or removed later. One undo takes the whole room back.
- Rooms side by side share their wall. `addConnectedWall` refuses a wall that lies on another one, so
  the part that is there already is used and only the rest is added.
- The names have the words that the placement rules look for, so "Suggest devices" works in these
  rooms at once. A second bedroom is called "Bedroom 2".
- The sizes are usual ones to start from, none below the minimum room sizes in the National Building
  Code of the Philippines (PD 1096). The Designer sets the real size.
- It needs the scale of the plan, as furniture does. A blank plan has one from the start.
- No new table, server address or package. The templates are part of the website, and a plan is saved
  as before.
- Not part of it: templates that VED makes itself, rooms that are not rectangles, and whole houses.
- Acceptance:
  1. Every template, also turned and with another size, gives the right walls, room, door and window to
     the millimeter, and is the same after saving and opening the plan again.
  2. Rooms side by side never have a double wall, on all four sides and with different lengths.
  3. A room that would lie on another room or outside the sheet is not placed, and a short message says why.
  4. "Suggest devices" gives devices in the rooms whose names the rules know.
  5. The flat plan and 3D show the same room. Placing one adds nothing to the material list.
  6. It works with the mouse, with the keyboard and on a phone.
  7. All screen tests, server tests, lint and build pass, and no older test is weakened.

### Phase 7 — Manuscript and diagrams

R1, R2 and R4 can start now. R3 and R5 wait for Phases 1–5 so the scope, ERD and
diagrams describe the final system. Chapter edits go through
`docs/manuscript/revision-20261104/revisions.json` and `revise_chapters.py`.

- **R1** (M1–M4, M23): new title everywhere it appears (chapters, `AGENTS.md`,
  `docs/history/FUNCTIONAL_SPEC.md`, presentation, Gantt and use-case diagrams); spacing; remove
  personal-communication citations; list the flagged citations for the user to verify.
- **R2** (M5–M9): move the three-role workflow paragraph to Scope; rewrite the SOP as "how"
  questions with the Client view in SOP 3; shorten its last paragraph; move Specific
  Objective 3 to Methodology; add labor to scope (T3.4).
- **R3** (M10, M11, M13, M15–M19): client data gathering first; participants and a client
  survey/interview appendix; interviewees by position; Agile phase names; Product Backlog;
  Table 4 with electricians and recalculated percentages; Time and Place matched to the
  Gantt (`docs/gantt/diagram-dates-corrected-20261104/`) with corrected wording; the six
  sprint boards (`docs/planning/diagram-dates-corrected-20261104/`) with deliverables.
- **R4** (M14): check why DepEd Order No. 01, s. 2023 is cited and keep or remove it.
- **R5** (M12, M20–M22):
  - Theoretical framework: rebuild as an editable source with Admin arrows to specific
    modules, correct Client cost arrows and the new title (`docs/framework/README.md`
    lists the current figure's issues).
  - Context Diagram: new source with only Administrator, Designer and Client.
  - DFD: update `docs/dfd/build_paper_dfd.py` to drop the Google/OIDC and
    SMTP entities and the combined actor entities, and label the Process 1.0 breakdown
    Level 2.
  - ERD in the Appendices, regenerated with the new tables (`docs/erd/`).
  - Update the presentation title and framework slide
    (`docs/presentations/ved-thesis-20261104/`).

## 5. Open questions

| # | Question | Owner | Blocks |
|---|---|---|---|
| Q1 | Placement rules; meaning of "blank floor plan". **Answered 16 Dec 2026: an empty workspace. The Designer enters rooms and sizes (or picks a room template), then the AI places devices. Rules start from Philippine Electrical Code minimums, labelled as references for VED to confirm. Every placement is a proposal to accept.** | VED / User | T6.1–T6.4 |
| Q2 | What a quotation is. **Decided 16 Dec 2026 (left to the developer): the quotation is generated from the saved estimate (materials + labor + add-on + markup) and becomes binding when the Client accepts it.** | User | T3.3 |
| Q3 | Is a site visit always required? **Answered 16 Dec 2026: always required before an estimate is released to the Client.** | User | T3.2 |
| Q4 | What the "extra charges" are. **Answered 16 Dec 2026: a percentage add-on to the material estimate, set by Admin and included in the final bid.** | User | T2.4, T3.4 |
| Q5 | CCTV layouts; Maintenance/Repair plans. **Answered 16 Dec 2026: CCTV uses the data layout type; Maintenance/Repair floor plans are optional.** | User | T1.3, T2.4 |
| Q6 | Is the service category single-select, or can Renovation and Maintenance/Repair be combined? **Answered 16 Dec 2026: single-select.** | User | T1.2 |
| Q7 | Labor basis and markup. **Answered 16 Dec 2026: labor rate × floor area (m²); markup applies to materials + labor.** | User | T1.4, T3.4 |
| Q8 | Which Designers Clients choose from. **Answered 16 Dec 2026: the active Designer accounts Admin has created; no names hard-coded.** | User | T2.3 |
| Q9 | Who is in project messages (Admin only, or the assigned Designer too)? Can a pending Client start a request before activation? **Answered 16 Dec 2026: Client, Admin and the assigned Designer; a pending Client waits for activation.** | User | T5.1, T2.1 |
| Q10 | Who writes the process and terms text? Is a typed name needed to agree? **Answered 16 Dec 2026: Admin edits it in Settings; the Client ticks a checkbox (stored with date and text version).** | User | T2.2 |
| Q11 | Why the manuscript cites DepEd Order No. 01, s. 2023. **Answered 16 Dec 2026: keep it as the research ethics and standards reference; verify the order's actual content before writing the sentence.** | User | R4 |
