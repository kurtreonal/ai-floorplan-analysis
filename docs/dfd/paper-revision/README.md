# VED DFD — original-design paper revision, 31 October 2026

Open VED-DFD-Paper-Revision-2026-10-31.drawio in diagrams.net. All shapes, text, stores, continuation circles and arrows are native editable objects. Each drawio.png also opens as an editable individual page.

This replaces the rejected seven-page arrangement. It retains the ORIGINAL five-process staggered overview and its process positions, numbers, open-ended stores, black-and-white notation and circulating orthogonal arrows. The design reference is the seniors' manuscript, physical/printed pages 118–121. Reference content was not copied into the VED data model.

Four compact drawing pages follow that composition:
1. Connected five-process overview.
2. Access and account continuation (1.1–1.4).
3. Analysis/review (2.1–2.3), followed by layouts/publication (3.1–3.3).
4. Routing/measurement (4.1–4.3), followed by costing/export (5.1–5.3).

Changes from the original: Admin-managed accounts and password/linked-Google sign-in; email verification/recovery and revoked access; guarded reset/archiving; pending Client intake and role-scoped project communication; Admin allocation; saved shared geometry; Designer proposals and Admin approval/return/publication; withdrawal of Client visibility; captured historical costs; material catalogues/pairings; separate Admin/Designer CSV/XLSX BOM exports. Client published-output reads have separate arrows from private exports.

Current code allows Clients to submit pending project details/originals for Admin review. This is distinct from editing a design. Only associated, currently published saved layouts and cost versions are visible to Clients. Approval shown here is the application's publication decision, not professional electrical certification. Quantities/draft previews remain qualified planning results.

Logical stores preserve the ORIGINAL numbering: D1 accounts/roles/security; D2 projects, originals, processing evidence, legends and review records; D3 shared layout versions; D4 route versions/measurements; D5 catalogues, prices and captured estimates; D6 common publication, association, communication, activity and preservation records. Combined store codes identify several existing record groups, not new proposed tables. Original files and history remain preserved.

Matching continuation pairs carry the same payload and opposite arrival/departure direction: K cost query; G reviewed geometry; L metric geometry; R measured routing; V publication references; E export query; X CSV/XLSX BOM file. A repeated actor/store denotes the same external role/logical records.

Repository evidence: local_accounts.py and authentication.py; client_intake_service.py and client_workflow_service.py; draft_approval_service.py and approved_bom_publication.py; workspace_reset.py; routes/estimates.py, contact.py and notifications.py. source-manifest.json records source hashes. The previous audit is retained in ../update-20261031/README.md; its six-process numbering and rejected layout do not apply to this revision. No PDF-report endpoint or completed end-to-end VLM migration is claimed.

PASS: native XML parsing/references, 5 main + 16 detailed processes, preserved main positions, text fit, matched continuation payloads, overview/detail keys, zero crossed flows, zero arrow-through-node/other-label collisions and no overlapping nodes/flow captions. Checks run again after blank-band compression. Editable PNG metadata was reopened and checked. All four previews were visually inspected during authoring.
NOT TESTED: import in the diagrams.net application; application/API/database runtime tests (diagram-only work). No application code, database, original source ZIP/PDF or earlier diagram was modified.
