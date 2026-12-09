# Contact forms and PDF exports

Designers and Clients use **Contact Admin** in the workspace header. The compact
form saves a subject and message. Their message history and Admin replies are
visible in the same dialog. Admin uses **Contact inbox** in the header to read
requests and reply to signed-in users. Opening a message marks it read.

The separate contact section at the bottom of the public landing page accepts
name, email, subject and message. Visitors do not need an account. These requests
appear in the Admin inbox as website visitors; Admin can use the provided email
link to reply. Public submissions do not create accounts or send automated email.

Messages are stored in the `contact_messages` table. Reads require authentication:
Admin can read the inbox; Designers and Clients can read only their own messages.
Only Admin can mark requests read or reply. Submissions validate the application
origin, limit input lengths, include a honeypot, and allow five requests per hour
per signed-in user or public source address per application process. This is a
local prototype limit, not a distributed anti-spam service.

## Setup

Normal development schema initialization includes the new SQLAlchemy model.
For an existing local database whose application account cannot create tables,
run the explicitly additive initializer with a DDL-capable connection:

```powershell
backend/.venv/Scripts/python.exe scripts/provision_contact_inbox.py --xampp-config C:/xampp/phpMyAdmin/config.inc.php
```

The command reads the local administrator connection without logging credentials,
creates only the missing contact table, and does not modify existing records.

## PDF downloads

**Export BOM PDF** appears beside the existing spreadsheet download. **Export
cost estimate PDF** appears in the saved estimate breakdown. Clients can download
both documents from the Admin-published project BOM.

`@react-pdf/renderer` builds real PDF text, tables and an embedded VED logo.
The logo is at the top right; project name, location, client/property owner and
subject are on the left. Headers and page numbers repeat across pages. The header
flows to accommodate long project information. The renderer is loaded only when
exporting. No screenshot or browser-print conversion is used.

Quantities, line amounts and totals come from backend BOM data or the selected
saved/published estimate. The document adapter does not recalculate prices or
reprice historical versions. Draft and partial estimates retain those labels.
`EstimateDocument.js` is shared React-PDF document code: browser downloads use
`pdf(document).toBlob()`; the same component can use React-PDF's Node renderers.
FastAPI remains the application backend; no extra Node HTTP server is required.

Visible metric length units use `mtrs`; piece units use `pcs`. The common display
formatter preserves API values such as `meter` and `piece`, purchase-unit
conversions, stored geometry and the existing imperial display preference.

## Verification

- Frontend lint and production build; backend Python compilation.
- Contact API submission, inbox/read/reply, sender-only visibility, invalid input,
  role and origin rejection using a MySQL transaction rolled back afterwards.
- Headless browser checks for Client, Designer and Admin dialogs, keyboard close,
  public contact section, and narrow screens (320/390 pixels) without horizontal
  overflow. Role-specific browser checks use isolated mock API records.
- Actual browser React-PDF download and Node rendering; extracted selectable text,
  captured totals, units, embedded logo, repeated headers and page numbers.
- Rendered and visually inspected ordinary, multipage and long-metadata PDFs.

No new test files were written. The production build retains the existing large
chunk warning; React-PDF adds a separate chunk fetched only for PDF exports.
