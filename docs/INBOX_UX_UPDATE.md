# Inbox and Client project-request UX

Updated November 3, 2026.

## Changes

- Admin, Designer and Client use the same Inbox/Sent layout. Whole message rows
  show the correspondent, subject, preview, date and unread state. Clicking a row
  opens its full conversation with From/To details and preserved replies.
- Admin Compose searches available VED users by name/email and selects one Admin,
  Designer or Client. Disabled accounts and the sender are excluded. Delivery is
  within VED; website visitors retain the existing email-reply link.
- New replies append to a conversation instead of overwriting its previous
  reply. Original messages and legacy replies remain readable. Reading a thread
  marks only the viewer's incoming messages as read.
- Direct conversations are restricted to their participants. Legacy messages to
  the Admin team remain in the shared Admin inbox. Client/Designer cannot search
  the Admin recipient directory or choose arbitrary recipients.
- Designer comment notifications show the author, subject and a short preview.
  Their full comment uses the same message reader. Existing project access rules
  remain in force; private Designer comments are not exposed to Clients.
- Client New project and Add files open in a modal. Existing intake, budget,
  preferred-Designer, layout-type, upload and retry rules are retained. Closing
  is blocked while submission is running; successful submission refreshes the
  project list and displays its confirmation there.
- The activity API projects structured summaries into plain language, including
  older records. Internal audit payloads remain intact because read cursors and
  workspace recovery use them. Activity rows also show the actor's name.

## Schema and preservation

`scripts/extend_contact_inbox.py` extends the prototype's existing
`contact_messages` table with nullable `recipient_id` and `thread_id`, their
indexes and foreign keys. No tables, original messages, replies or files were
removed. All three pre-existing messages were retained.

The default script mode is read-only. Use the configured schema-administration
connection for `--apply`; `--xampp-admin` explicitly uses the existing local
phpMyAdmin connection for loopback databases without changing application
credentials. No production migration framework was introduced.

## Verification

- PASS: Python syntax checks, focused JSX ESLint and production frontend build.
  Existing large-chunk build warnings remain.
- PASS: running OpenAPI exposes the new recipient and conversation endpoints.
- PASS: Admin recipient search, direct delivery, append-only replies, unread
  delivery and Client receipt checked through in-process API requests inside an
  outer database transaction. All verification messages were rolled back.
- PASS: Client and unrelated Admin access to a direct thread returned 404;
  Client recipient selection and Designer directory access returned 403.
- PASS: all 792 existing activity rows were checked; all 12 structured payloads
  projected to text, with no structured payload left in display summaries.
- PASS: live Designer inbox and preserved legacy conversation reviewed at the
  default desktop size and at 390 px phone width. The viewport was restored.
- NOT TESTED: authenticated Admin/Client browser interactions, actual message
  delivery to other users and a new Client project submission. Existing data was
  not used for these mutations. No automated test files were written.

## Main files

- `frontend/src/features/contact/`: inbox, compose, recipient picker and reader.
- `frontend/src/components/NotificationCenter.jsx`: comment preview/reader.
- `frontend/src/features/projects/ClientPortal.jsx` and
  `ClientPlanSubmission.jsx`: Client request/upload modal.
- `backend/app/services/contact_service.py` and
  `backend/app/repositories/contact_repository.py`: delivery and access scoping.
- `backend/app/services/activity_presentation.py`: readable audit summaries.
