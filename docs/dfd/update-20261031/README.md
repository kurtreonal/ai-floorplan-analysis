# Updated VED Data Flow Diagram — 31 October 2026

The attached `drive-download-20261030T184520Z-1-001.zip` supplied the previous six diagram images and their embedded editable XML. The updated diagram keeps its black-and-white Gane-Sarson notation: numbered process boxes, rectangular external entities, open-ended data stores, orthogonal arrows and matching continuation circles. Larger labels and repeated entities/stores keep the added flows readable.

The result has **seven pages: one overview with six main processes, followed by one continuation for each process**. All shapes, text and arrows are native editable draw.io objects. Each `.drawio.png` also contains its own editable page. Open the `.drawio` file with diagrams.net using **File → Open From → Device**.

## Changes established from the current repository

| Previous diagram | Current behavior represented |
|---|---|
| OIDC identity resolution; Client was planned | Admin provisions managed accounts. Password sign-in and previously linked Google identities use the signed server session. Unknown Google identities cannot create accounts. Verification, recovery and account revocation are represented. |
| General Designer project workflow | Admin creates/updates project information and confirms Client/Designer allocation. Designers open assigned workspaces. Project deletion archives the project and retains originals/history. |
| Client limited to future viewing | Client role is implemented. Client can submit project details, budget, preferred Designer and original files while intake is pending Admin review. This is distinct from design editing. |
| Saved layouts available for Client viewing | Client publication checks project association and current approval state. Only approved saved versions and captured cost data leave this boundary; the live Designer draft is not exposed. |
| Approval implied by generic reviewed geometry | Designer saves/submits a proposal; Admin approves or returns it with a required comment. Publication approval is distinct from technical canonical-layout approval and professional electrical approval. |
| No withdrawal flow | Return/unapprove removes Client visibility. Old immutable BOM files remain stored but cannot restore withdrawn access. |
| General material prices/estimates | Catalogues, assemblies, wire/conduit pairings, purchase lengths, product choices, provisional quantities, budget comparison and captured historical costs are distinguished. |
| Limited export description | Actual BOM exports include CSV/XLSX. This diagram does not claim an implemented PDF-report endpoint. |
| No communications or maintenance coverage | Scoped Designer notifications, contact messages/replies, read marks, recovery emails, session revocation, backup/reset controls and project archiving are included. |

## Pages and numbering

1. **Level 1 overview:** 1.0 Accounts and Sign-in Security; 2.0 Project Intake and Assignment; 3.0 Floor Plan Analysis and Review; 4.0 Layouts and Client Publication; 5.0 Routing and Measurements; 6.0 Materials, Costs and Exports.
2. **1.1–1.4:** managed accounts, authentication, verification/recovery/methods, revocation and safe workspace archiving.
3. **2.1–2.4:** pending Client intake, Admin allocation, assigned Designer workspaces, contact/notifications.
4. **3.1–3.4:** source preparation, local AI/CV analysis, human review and legend/dataset authority.
5. **4.1–4.4:** shared layouts, submission/decision, publication/withdrawal, associated Client reads.
6. **5.1–5.4:** explicit routing inputs, proposals, measurements and versioned route saving.
7. **6.1–6.4:** catalogues/pricing, draft BOM/costs, immutable captures and authorized exports.

The original 2.0 combined project/source handling and AI review; these are now separated into 2.0 and 3.0. The previous layout, routing and cost processes become 4.0, 5.0 and 6.0. Main processes exchange data, not execution commands. P continues approved review references into cost capture; E returns captured cost data for publication. Both letter pairs have exactly matched payloads and directions.

## Logical data stores

These are logical groups, not a proposal to add database tables. Repeated codes refer to the same records; combined codes identify data used from several groups.

| Code | Data represented |
|---|---|
| D1 | Users, roles, password hashes, linked identities, access revisions, recovery/challenge/trusted-device records and assigned authority. The signed session itself is not a new local JWT store. |
| D2 | Projects, budgets, Client associations, Designer assignment, pending intake, floors, original files and their references. |
| D3 | Processing jobs, source evidence/artifacts, immutable candidates, saved review revisions, symbol legends and approved class information. |
| D4 | Shared geometry and saved layout/version references used by 2D, 3D, routing and publication. |
| D5 | Routing/circuit configuration, observed/generated provenance, route versions and measurements. |
| D6 | Materials, assemblies, pairings, defaults, catalogue/project/item prices, draft BOM sources, estimates and captured publication cost files. |
| D7 | Publication references, Admin decisions/comments, activity, contact messages/replies and read acknowledgements. This does not imply a newly created notification table. |
| D8 | Workspace reset request/status, backup references and preservation controls. Reset waits for processing jobs and a successful backup; it preserves original files and protected history. |

Query/selection arrows supply lookup criteria; they do not imply that a preview or Client read modifies the selected data. Draft inputs are not final approved quantities. Captured prices remain historical until a new estimate/capture/publication is explicitly produced. Unresolved scale, height, wiring evidence and incomplete costs stay qualified.

## Code evidence inspected before authoring

- `backend/app/api/routes/auth.py`, `email_security.py`; `services/local_accounts.py`, `authentication.py`: managed password/linked Google sign-in, signed sessions, method changes, verification/recovery and no OAuth auto-provisioning.
- `api/routes/client_workflow.py:30`, `:44`; `services/client_intake_service.py:43`, `:79`: pending Client requests/original uploads, own-project checks and restriction after assignment.
- `api/routes/projects.py:142`, `:175`; `services/project_service.py`; `client_workflow_service.py:89`: Admin project creation/editing/allocation and archive-only deletion.
- `api/routes/draft_approvals.py`; `services/draft_approval_service.py:60`, `:105`: Designer submission, current-revision Admin approval/return with comment and supersession checks.
- `services/client_workflow_service.py:147`, `:196`; `approved_bom_publication.py:72`: exact saved-version publication, approved saved-draft presentation, captured BOM costs, association/withdrawal checks and budget comparison.
- `api/routes/notifications.py`, `contact.py`; `services/designer_notifications.py`, `contact_service.py`: scoped communication, read marks and permitted replies.
- `api/routes/material_assemblies.py`, `materials.py`, `application_defaults.py`, `estimates.py:84`: catalogue/assembly/pairing administration and actual CSV/XLSX exports.
- `api/routes/processing.py`, `demo_interpretation.py`, `layouts.py`, `routing.py`; existing AI/review, layout, routing, measurement, BOM and estimate services: source-preserving analysis, shared geometry and versioned planning outputs.
- `api/routes/workspace_reset.py`; `services/workspace_reset.py`; `docs/ADMIN_REVIEW_NOTIFICATIONS_AND_RESET.md`, `PUBLICATION_20261030.md`: guarded reset/archiving and preservation requirements.

This is a static code and document audit. No account, database record, approval, reset, model or application behavior was changed. No application runtime test is claimed. The input ZIP remains unchanged.

## Verification

- **PASS:** native XML parses; IDs/parent/source/target references are valid; there are no embedded screenshot substitutes.
- **PASS:** six overview processes expand into 24 numbered detail processes; every process has input and output.
- **PASS:** P/E continuation payloads match, and Google/SMTP exchanges match overview/detail labels.
- **PASS:** Client flows reach only account methods, pending intake/contact and published-output reading. Client does not reach design mutation, routing or private BOM/export processes.
- **PASS:** no crossed flows, arrow-through-node collisions, arrow-through-other-label collisions, overlapping nodes or overlapping flow labels; text-fit checks pass.
- **PASS:** all seven generated pages were visually reviewed.
- **NOT TESTED:** importing the file in the diagrams.net editor. Native XML and editable PNG metadata were checked independently.
- **NOT TESTED:** application test suite, API runtime and live database workflows, outside this diagram-only task.

`verification.json` and `source-manifest.json` record validation and source hashes. `../build_updated_dfd.py` rebuilds the editable file and previews.
