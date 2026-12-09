# Admin dashboard

Admin now lands on the overview at `#/app`. The first action is Create new
project, introduced by a short three-step workflow. Position, clear wording and
the normal primary-button treatment establish priority without flashing or a
decorative highlight.

The dashboard includes:

- Active projects, pending client endorsements, recent submitted proposals and
  unread contact messages, with direct links to the next action.
- A client-request queue, project-stage distribution and the six most recent
  projects, including Client, location, Designer and allocated budget.
- People and access, material prices, device assemblies, wire/conduit pairings,
  device legends and shared-default shortcuts.
- Recent administrative activity and active Designer assignment counts.
- Setup guidance for whichever managed account types are missing, plus explicit
  empty, loading and partial-failure states. Unavailable counts show a dash.

Creation opens the existing project form, retains its required budget,
availability and Admin instructions, and continues to the created project.
Closing is disabled while creation is pending. No replacement project-creation
API or database schema was introduced.

Management screens remain at `#/app/admin/{section}`; sections are users,
reviews, activity, prices, assemblies, pairs and legends. Shared defaults links
directly to `#/app/settings?section=defaults`. Clients and Designer dashboards
retain their existing workflows. API authorization remains server-side.

## Data and limits

The overview reuses the existing projects, accounts, draft-submissions, activity,
contact, material-catalog, symbol-legend and application-default APIs. Proposal
figures describe recent review history from the existing capped endpoint, not
all-time totals. Project budgets are displayed individually; no new frontend
estimate calculation or price snapshot is introduced. Designer counts represent
active assignments, not availability or capacity.

Refresh retries the overview and inbox. Contact reads/replies and account changes
update their overview. A last-checked time identifies the snapshot; no live-data
claim or polling dashboard was added. Destructive reset stays in Admin settings.

## Verification

Lint and the production frontend build were run. Read-only browser previews with
synthetic data covered the creation form and initial focus, review and defaults
deep links, inbox opening, empty setup guidance, partial-source failure, and
1280px, 768px and 375px layouts. Horizontal scrolling is contained within the
recent-project table. No database writes or test files were added for this task;
actual project creation and approval mutations were not executed in the preview.
