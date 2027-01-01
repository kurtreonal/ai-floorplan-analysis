# Features

What the app does today, by area. This replaces the dated checkpoint notes of
October–November 2026; their full text is in Git history (see the end of this file).
All outputs are planning and estimation results, not approved electrical designs.

## Home page

- The public home page (U4) introduces the app to people without an account. It has a sample
  house to try: see the devices found, answer the two the software is unsure about, draw the
  wiring, and watch the plan rise into 3D. The count, the wiring length and the material list
  follow each correction.
- The 3D house is furnished and lit at night. Visitors can turn it, switch each light, and look
  at an outlet, a switch, a light and the panel up close. The devices are the app's own 3D
  models, without the maker's name. A picture of the house takes its place while it loads, and
  stays in browsers that cannot show 3D.
- A menu link covers the page with five dark bars and the name of the section, then uncovers it.
  With "reduce motion" on, the page jumps there at once.
- The house and its numbers are made up and labelled as a sample. It shows quantities and
  lengths, never prices, and sends nothing to the server.
- The rest explains the project steps, what the Client receives, what each role can do, and
  that a Designer checks every suggestion and plans are not permit-ready. The contact form is
  under "Messaging and notifications".
- It works by keyboard and on a phone, and stays still for people who turned motion off.

## Menus

- Every page has one menu at the left; on a phone it folds behind "Menu" at the top.
  - Admin: Home, Projects, Reviews, Messages, Prices and materials, People, Settings.
  - Designer: My work, Projects, Messages, Symbol labelling.
  - Client: My projects, Messages.
- A number beside a menu item counts what is waiting: unread messages, plans to review,
  people waiting for an account. It is read again every minute and after each change.
- The button with the person's name opens Your account, the dark theme and Sign out. It is
  the same for every role.
- Settings (Admin only) holds what everyone shares: bid rates, shared defaults, process and
  terms, placement rules, symbol labelling, the activity log and workspace data.
- Old addresses still open the right page: `#/app/settings` opens Your account, and
  `#/app/settings?section=users` opens People.
- The parts of People and Settings have their own addresses, so refresh and Back keep the open one.
- The plan editor fills the window, so its menu opens from the button at the top left.

## Accounts and sign-in

- Admin creates Designer and Client accounts with a username and password
  (People). Names are first/middle/last; phone (7+ digits) and location are
  required. Google never merges users by email; existing users link Google after signing
  in (Your account → Signing in).
- Google sign-up (T2.1): someone VED does not know who signs in with Google sees "VED has
  not opened your account yet" and gets no session. The request appears under
  People → New accounts; Activate creates a Client account linked to that Google
  account and emails them (they can set a password later with "Forgot password"), Reject
  keeps it blocked.
  Repeat sign-ins update the same request.
- Register (U3, `#/register`): name, email, phone, city and password, or "Continue with
  Google". A 5-digit code confirms the email, then the person waits for an Admin in the same
  list. Activate opens a Client account with the password they chose and emails them;
  Reject erases the form and keeps that email address out. Registering can never give the
  Admin or Designer role. If the email already has an account, the page looks the same and its
  owner gets an email about it. Signing in too early says "VED has not opened your account
  yet", and only when the password is right. Forms nobody confirms are erased after a day.
- Sign-in is one step (U2): email or username with the password, or "Continue with Google".
  A wrong name and a wrong password get the same message, so it never tells whether an account
  exists. Someone already signed in goes straight to the app. There is no extra code step on
  a new device.
- One email address belongs to one account. Creating, editing or activating an account with an
  address that another account uses is refused, and a username may only be an email address
  when it is the person's own. When an Admin changes an email, the old address stops working.
- Passwords need at least 8 characters.
- Every code goes to the account email (the profile email, shown masked):
  - **Forgot password** (`#/forgot`): the code and the new password on one page.
  - **Change password** in Your account: code → new password. The old password is not
    needed, so an Admin who forgot it can still change it.
  - **Change email**: a code to the new address confirms it.
- Every new password is logged with who set it and when, never the password itself
  (PASSWORD_CHANGED, or PASSWORD_SET_BY_ADMIN). `/api/auth/methods` returns the date as
  `password_changed_at`; it is null for a password last changed before 24 December 2026.
- Connecting or disconnecting Google needs no password. Codes use the SMTP settings in
  `.env`; without them the screens say email is not set up. If the mail server rejects
  the sender sign-in (for Gmail, a revoked App Password), every code email fails for
  every account. The screens then say so, and the API log records the SMTP reply code.
  The fix is a new App Password in `SMTP_PASSWORD`, followed by an API restart.
- Removing a user deletes their profile, credentials, Google links and recovery
  channels, keeps an anonymized authorship key and history, and revokes sessions.
- Password forms show a live mismatch warning; the server rules stay authoritative.

## Admin

- Home (`#/app`) says how many things need the Admin and starts with the most urgent one:
  requests to check, plans to review, rejected plans, final bids, designers to assign, messages
  and new accounts. Below it is what waits for a Designer or a Client. Before the first project it
  lists what VED still needs: material prices, the process and terms, and a Designer. If something
  can't be read, the page says which part instead of leaving it out.
- Projects (`#/app/projects`) lists every project with its Client, Designer, step and who it waits
  for, with tabs by who has to act and a search on project, Client, Designer or location. Old
  links to one Client's projects open it with that Client's name in the search.
- Creates projects on their own page, `#/app/projects/new` (Client, location, budget, service category and scope, floor-plan availability:
  available now / later / unavailable), associates a Client and assigns a Designer.
  A Client's preferred Designer only pre-fills the choice. The project history records
  whether the Admin confirmed the request or assigned someone else.
- The project page (Admin and Designer) shows the five steps of a project (Request, Design,
  Approval, Final bid, Work), one card that says what to do next or whom VED waits for, and five
  tabs: Overview, Plans, Costs, Visits, History. Each tab has its own address
  (`#/app/projects/{id}/costs`), so Back and refresh keep it open. Editing the details, moving
  the project by hand and deleting it are under More.
- Every project has a workflow stage: Submitted, Validated, Returned to client,
  Site visit scheduled, For quotation, For design, For review, For client approval,
  Client approved, Client rejected, Bid finalized, In progress, Completed. Client
  requests, assignments, draft submit/return/approve, publication and Client decisions
  record stages automatically. Under More an Admin can move a project to any stage the
  workflow allows, with a note (other moves are refused). The History tab lists everything,
  newest first. Older projects with no recorded stage get one worked out from their current state.
- While a request is Submitted, Validated or Returned, the Overview tab shows the
  request and names what is missing. The required fields are project name, location,
  contact number, service category and scope,
  allocated budget, floor-plan availability, and the floor-plan files when the Client
  marked them available now. The Admin can Validate only when all are complete, or Return
  the request with a note; the Client sees the note, who sent it back and when. Both record
  a workflow event and an activity entry (REQUEST_VALIDATED, REQUEST_RETURNED).
- A returned request shows "Change these details" to its Client, who can change the project
  details, scope, budget and floor-plan availability, then "Send again". That moves it
  back to Submitted (CLIENT_REQUEST_RESUBMITTED) and closes editing until the Admin
  returns it again. Only that Client can edit it; Admins and Designers get 403.
- A Designer can send a note (up to 500 characters) with a plan. The Admin's review list and
  the plan's submission status return it as `note`. It belongs to that submission only: a plan
  sent again without a note shows none. Once decided, the status also returns which Admin
  approved or returned the plan, and when.
- Site visits: on the Visits tab the Admin or the assigned Designer schedules a visit
  (start and end, optional notes). It must start in the future and end after it starts.
  A scheduled visit is marked completed once it has started, or cancelled. Scheduling
  records the "Site visit scheduled" stage where the workflow allows it, and every change
  adds an activity entry. The Client sees every visit on the project's Visits tab, and the next one on My projects.
  Times are local wall-clock times. The `site_visits` table is new: run
  `python -m app.core.schema` on an existing database; until then the panel stays empty
  and scheduling answers 503.
- The Client's free times limit site visits: while the Client has upcoming ones, the visit form
  offers only those and the server refuses anything else. If the Client gave none, any future
  time can be booked and the page says so. "Client's free times" lists them, read-only.
- Site-visit publication gate: Settings → Shared defaults → Site visit has "A site visit must be
  completed first", on by default. While it is on, approving a
  Designer proposal and publishing the approved BOM both answer 409 until the project has
  a site visit marked completed. An Admin can turn it off. Returning a proposal is never
  blocked. On an existing database, run `python -m app.core.schema` first so visits can be
  recorded; without the `site_visits` table every approval waits.
- Quotations: on the Costs tab the Admin writes a quotation when the Client first
  visits or talks with VED, before a Designer is assigned or an estimate exists: the quoted
  scope, an amount, a currency and an optional validity date. Every save is a new version;
  older versions never change. Publishing a version shows it to the Client (moving the
  project to "For quotation" where the workflow allows it); an expired version can't be
  published. The assigned Designer can read them. The Client sees the newest published
  version on their project list, and `/api/client/projects/{id}/quotations` lists all
  published versions. Quotations written by hand aren't held back by the site-visit gate. The
  `project_quotations` table is new: run `python -m app.core.schema` on an existing
  database.
- Final bid (Admin only): on the Costs tab the Admin enters the floor area and
  finalizes the bid from the approved BOM. The server adds the extra charges (a percentage
  of materials), labor (rate per m² × floor area) and then markup on that subtotal, using
  the rates in Settings at that moment. Those rates and every amount are kept with
  the finalization, so later rate changes never alter it. Finalizing is refused while the
  approved BOM has unpriced or unmeasured rows, uses more than one currency, or a rate is
  not set. Each finalization saves its grand total as a new, unpublished quotation version,
  and moves a project at "Client approved" to "Bid finalized". That version's text names
  what the total covers, never the rates or floor area, and publishing it needs the
  completed site visit while the gate is on. The
  `project_bid_finalizations` table is new: run `python -m app.core.schema`.
- A final bid applies only to the approved BOM it was made from. When that BOM is replaced
  (a price refresh that changes a price, another approved plan) or withdrawn (a returned
  plan), the bid stays in the history but is no longer shown as the final total, and its
  unpublished version can't be published. The Admin is told to finalize again.
- Client decisions: the Client approves or rejects two things the Admin published: the
  approved plan with its BOM, and each quotation, including the final bid. Rejecting needs
  a reason. A decision is final for that version (a second one answers 409) and is kept as
  proof of agreement. Only the version the Client sees now can be decided on: a replaced
  plan or BOM, an older or expired quotation, and a final bid made from an earlier BOM are
  refused. The History tab shows the Admin and the assigned Designer what was decided,
  by whom, when and why. The `client_decisions` table is new: run
  `python -m app.core.schema` on an existing database.
  - Approving the plan moves the project from "For client approval" to "Client approved";
    rejecting it moves it to "Client rejected". If a price refresh then changes the BOM,
    the project returns to "For client approval".
  - A decision on a quotation written by hand is recorded only; the stage doesn't move.
  - Accepting the final bid keeps "Bid finalized", and the Admin can then move the project
    to "In progress"; until then that move is refused. Rejecting it moves the project to
    "Client rejected", and the next final bid returns it to "Bid finalized".
  - After an acceptance the Admin can still publish a newer quotation or bid. The accepted
    one stays marked "Agreed price" until the Client accepts the newer one.
  - The estimate PDFs show the Client's decision on the plan and on the final bid, or that
    it is still awaited, in the Client's and the staff's copies.
- Labor and markup in estimates: under the approved BOM (estimate page and Client portal)
  and in the cost-estimate PDF, the finalized bid adds lines for extra charges, labor and
  markup and a "Final bid total". The Admin's copy shows the rates and floor area; the
  Designer and the Client see the amounts only, and the Client only the newest bid whose
  quotation version is published. Without a bid for the current BOM the Admin sees a
  non-binding preview of the current rates instead. A project-wide BOM CSV or XLSX export lists the
  same rows after the totals.
- Services: one category (New construction, Renovation or Maintenance / repair; a single
  choice) and at least one scope (Electrical, Data, CCTV). "Other" was retired; older
  projects' multi-select services are mapped onto the new fields for display and editing.
  New requests and edits refuse the old service fields (panel audit A-07).
- The service scope decides which plan layout types can be chosen: Electrical allows
  lighting and power, Data and CCTV allow data. Upload, Client upload, blank plans and
  layout changes refuse other types; older projects with no scope are not restricted.
- A Client can send one file covering one or more layout types, or tick "Lighting, power and
  data are in separate files" to send the three for one floor. The three are saved
  together or not at all: if any file fails, no floor, plan or stored file is left. This
  is offered only when the project's scope allows all three layouts.
- Before a new request, the Client reads which files VED takes and the extra-charge percentage
  the Admin set (`GET /api/client/upload-rules`). Labor rate and markup are never sent to
  Clients.
- A plan without a custom name is shown as "<floor> – <layout> layout" (for example
  "Ground Floor – Lighting + Power layout"), so renaming the floor renames it. A name a
  Designer gives the plan always wins.
- Settings → Bid rates: labor rate per m² of floor area, extra
  charges (% of materials) and markup (% of materials + labor). They start empty (no
  assumed rates) and only Admins can see or change them. Used by bid finalization (T3.4).
  An example with made-up amounts shows what the three rates do.
- Settings → Shared defaults: heights, usual door and window sizes, standard wires, paper and
  scale, what Designers see first, and the site-visit rule. Each group is one sentence until it is changed, and saves only its
  own values. New plans start with them; plans that exist do not change.
- If someone else saved a setting, a price or a text first, the page keeps what was typed and
  loads the newer version to compare. Nothing is replaced without a second save.
- Settings → Process and terms: the text a Client must agree to before sending a
  project request. Each save is a new version, and earlier versions stay readable as proof
  of what was agreed. Until the first save, the page warns that Clients agree to nothing and
  offers a draft of the app's steps for VED to review. It has no legal terms. The
  `process_terms` table is new: run `python -m app.core.schema` on an existing database.
- The History tab also shows the Client's agreement to the process
  and terms: the version, who agreed, when, and the exact text.
- Settings → Placement rules (Admin only): the rules that suggest devices for the rooms of a
  plan. An Admin adds, changes and removes them. Each names a device from the symbol legends,
  the sentence Designers read, its source, and whether it is a reference or confirmed by VED.
  - There are four kinds: a number in each room, one for every so many square meters, along the
    walls at a set distance, and beside each door. A rule covers every room, or only the rooms
    whose name has one of its words.
  - The app comes with no rules and suggests no numbers. The server checks each value and says
    which rule is wrong (`backend/app/services/placement_rule_kinds.py`).
  - Each save is a new version (`/api/admin/placement-rules`). Earlier ones never change and can
    be read on the same page. If another Admin saved first, nothing is lost: the page keeps what
    was typed and asks to save again.
- The preferred start date must be today or later, for Admin and for Client requests.
  An older date already saved on a project still loads, and it can be kept when
  other details are edited.
- Reviews has two lists: the plans that wait for the Admin, and the approved ones. Each plan has
  its own page with the sent version in 2D and 3D, its devices, the devices the software was
  unsure about, the materials with their cost, and the decision.
- Approving, returning and taking back an approved plan each need a comment. Taking a plan back
  returns it to the Designer and withdraws it from the Client; returns supersede earlier
  submissions.
- Approving a proposal publishes that plan and its BOM (captured quantities, prices and the
  scale and heights they were measured with, which the Client's 3D view keeps too)
  to the Client; this BOM is the Client's cost. "Send today's prices" on the
  Costs tab republishes it with current prices. Saved estimate snapshots are no longer
  published to Clients (panel audit A-01, decision D1, 18 December 2026).
- The review page shows the plan's priced subtotal and warns how many items have no price or
  are not fully measured; the last question before sending repeats it. A gap warns; it does not block approval
  (panel audit A-05, decision D2, 19 December 2026).
- "Open the material list" on the Costs tab opens the overall project estimate:
  the approved BOM the Client currently sees (read-only), then the working BOM that
  combines every floor's saved plan. The older snapshot tools, the found devices page and the
  saved 2D layout and 3D view were removed on 29 December 2026 (audit A-02). An old address opens the
  project's Plans tab.
- Prices and materials has four parts: Prices, Assemblies, Wire and conduit, and Symbol legends. Each is
  a table with search; Add and Edit open a panel at the side.
- Prices: add a material (code, name, category, unit, price, currency, and purchase length for
  rolls), change a price, or import an Excel file. A note counts the materials without a price and
  shows only those. The import lists every price of the file first, and saves the ticked ones.
- Assemblies: a whole device made of priced parts. The page lists the devices on the symbol list
  that still have no complete cost, and opens the assembly that is missing.
- Symbol legends: the symbols Designers can place. An Admin adds, renames, imports or turns off a symbol
  and chooses its picture. Turning a symbol off hides it from Designers and deletes nothing.
- Wire and conduit: a searchable table with the standard conduit of each wire, the conduit
  under the floor and how many other conduits Designers may pick. Add and Edit open a panel at
  the side. "Add suggested pairs" adds a planning guess for each wire that has none; the Admin
  checks each one.
- People lists Clients, Designers and new accounts. A person's panel shows how to reach them and
  their projects. From there the Admin writes a message, edits the account or removes access.
  Removing keeps projects, files and history. A blocked account stays in the list, marked
  "Blocked", and its panel has a button that lets the person sign in again.
- Symbol labelling (Admin: in Settings; Designer: in the menu): sets of sheets. In a set, someone
  draws a box around each symbol, names it and sends the sheet for approval; another person approves
  it. Training sets show the software's suggestions to accept or remove. Sheets of the final test
  never do. Everything works with the mouse, and most of it with one key ("?" lists them).
- Activity log: the newest 200 changes, with search and a link to the project.
- Workspace data: a reset takes the projects out of the lists and closes the other accounts. It
  shows the numbers first, needs a typed sentence, waits five minutes and can be cancelled.

## Client

- A new project request has two steps: the process and terms (how it works, what to prepare
  and the extra charge the Admin set), then the project details and floor plans. Once an
  Admin has saved the text, the Client ticks a checkbox to continue, and the server refuses
  a request without agreement to the current version. If the text changes meanwhile, the
  Client reads the new one and nothing typed is lost. A returned request needs a new
  agreement only when the text changed.
- Sends project requests and floor-plan files (or none, if the plan is not yet available),
  optionally asking for one of VED's active Designers (the accounts the Admin has created;
  removed or disabled accounts are not offered). If there is no plan, the form asks for the size
  of the place and sends it as the first message. A request belongs to the reviewing Admin until
  it is assigned.
- If a file fails after the request itself arrived, the page keeps the form and "Send the rest"
  sends only what is missing.
- My projects puts what waits for the Client first: a returned request, a quotation, a plan or a
  final bid. One card says what to do and opens the project. Each other project shows its step of
  five, who has it now and the Designer (the requested one until VED assigns one).
- Every project has its own address, so refresh, Back and a saved link open the same page. A page
  of someone else's project says that it can't be opened.
- The project page shows the five steps and what happens next. When something waits for an answer,
  it stands above the tabs in this order: the plan in 2D and 3D, its materials and cost, then the
  decision. The tabs are Plan, Messages, Visits, Quotations and History; Plan and Quotations
  appear once there is something in them.
- Decisions: Approve asks once more and says that the answer can't be changed. Reject needs a
  reason. A version that can't be decided on says why. If VED changed something meanwhile, the
  page explains it and loads the current version. A quotation can be answered before there is a
  plan.
- A returned request shows VED's note, who sent it back and when. The Client changes the details,
  adds a floor plan if needed, and sends it again.
- Visits: every visit to the project (booked, done and cancelled), without VED's internal notes,
  and the Client's free times (at least 30 minutes, up to 30 upcoming ones). A time with a booked
  visit stays until VED cancels the visit. The `client_availability_slots` table is new: run
  `python -m app.core.schema` on an existing database.
- History lists what happened, newest first: requests sent and returned, terms agreed, completed
  visits, plans and quotations published, the Client's decisions, and work started or completed.
  It shows only what the Client saw or did; a plan sent back to the Designer is not in it.
- Sees only associated projects and Admin-approved plans: a read-only drawing and 3D view, the
  captured BOM and its PDF downloads. Never Designer drafts.
- Once the Admin publishes a finalized bid's quotation, the approved BOM and the cost
  estimate PDF also show the extra charges, labor and markup as amounts and the final
  bid total. Rates, floor area and percentages stay Admin-only.

## Designer workspace

- My work (`#/app`) starts with the most urgent task, such as correcting a returned plan, and
  shows who each other open project waits for. Updates from VED open beside its title. Projects
  lists every assigned project, with tabs and a search.
- The Plans tab lists the plans by floor, with one status each and everything else under the
  plan's More button: rename, what the plan shows, the list of devices, the original file, file
  details, trash. "Re-analyze" reads a finished plan again, after a question. A reading can be
  stopped and tried again.
- Floors: “Add a floor” is on the Plans tab. Each upload chooses one or more layout types
  (Lighting, Power, Data); the type decides which devices and products are counted but
  never deletes detections. "Add a device" shows every type: one the plan leaves out says what
  it needs ("Needs Power"), and choosing it asks to add that layout type to the plan first.
- Projects without a plan: with Admin endorsement and "Unavailable", the Designer
  creates a blank drawing from width, length and layout types
  (`POST /api/projects/{project_id}/manual-floor-plans`). No AI detection runs.
- The plan editor shows the drawing with nothing open on it. The drawing tools are a small bar on
  the left; less-used things (messages, scale, paper, products, saving a picture, shortcuts) are in
  the menu of the plan's name. The editor stays light in the dark theme.
- The line at the top says what is left to do: how many devices to check, with "Next" to go
  through them, and the Admin's note on a returned plan. After sending it says who the plan waits
  for or who approved it. "Send for review" sends the saved version, with an optional note.
- The Wires list names what is still missing, such as a device that no wire reaches.
- Selecting a device, wire, wall or room opens a card with what can be changed; exact positions are
  under "More". Shift+click selects several, to change them together. "Lists" shows all devices,
  wires, walls and rooms with a search, and the material list with its total so far.
- Adding a device: the types of the approved legend, or a search through the others by name, code
  or alias. Each click on the plan places one, until Escape.
- Doors and windows: "Add a door or window" puts one on the wall under the pointer and shows its width
  before the click. It can be moved along the wall, made wider, turned or given its own heights. The
  usual sizes are estimates from the shared defaults. The scan also suggests doors and windows, in
  orange, and each counts only after a Designer confirms it. They are building parts: no symbol class,
  no price. In 3D the wall is cut open for them (`docs/DOORS_AND_WINDOWS_PLAN.md`).
- Editing works in 2D and in 3D on the same draft, with undo and redo, and by keyboard.
- A placed device's card shows what VED's placement rules say about it in that room: the text, its
  source, and whether VED confirmed it. It asks nothing and stops nothing. Without a rule about the
  device it is not there.
- Suggest devices (Add a device, or the device list): the server follows VED's placement rules
  for the rooms on screen and shows what each rule gives, with its source and whether VED
  confirmed it. A rule that gives nothing says why, for example that no room has its word.
  - The suggestions then wait on the plan with a question mark. The designer adds or removes
    each one, all of one rule, or all of them, and Undo brings them back. An added one becomes a
    placed device that can be moved and changed.
  - A suggestion is not in the material list, the wiring, the 3D view or what the Admin and the
    Client see until it is added. A review cannot be marked complete while one waits.
  - Devices of the same type that a room already has count for a rule, so asking again adds
    nothing twice. Suggestions stay with auto save, a saved draft and a new reading of the plan.
  - With no rules, or no walls and rooms, the app says so and suggests nothing.
    (`backend/app/services/placement_proposals.py`, `backend/app/geometry/placement.py`)
- Auto save: changes are kept on the server about a second after each one, and "Auto saved" shows
  under the Save button. After a reload, a closed tab or a new sign-in they are back when the plan opens;
  Undo returns to the saved plan. They are private to the Designer and are never counted, sent or shown
  to anyone. "Save draft" still makes the version that others can see. If two windows change the
  same plan, the second one says so instead of writing over the first.
- Measure: click the first point, then the second, or hold the button and drag. The ends go to a wall
  corner, a wall or the middle of a device nearby; Shift keeps the line straight. Each end can be dragged.
- Legend artwork: exact uploaded or source crops first, equivalent labels as
  fallback, a neutral marker when none exists; display images have transparent
  paper and trimmed margins. PEC reference images are available in Add/Edit legend.
- Wiring: continuous drawing with joins and endpoint magnets; joined segments share
  circuit and height settings; grouped height editing; A* homerun and panel-route
  proposals stay unresolved until a Designer accepts them.
- Homeruns: with one panel on the drawing, each homerun mark gets a suggested route to it. With several
  panels the software suggests the one with the shortest way and marks it "our guess". The mark's card
  asks "Does this go to …?". The Designer confirms it there, confirms all guesses at once in the wiring
  list, or chooses another panel for one mark or for all marks not confirmed yet. A route to a guessed
  panel is never counted. A plan without a panel says so and offers "Place the panel". A homerun without
  a route says why on its card. The circuit number and panel letters inside a mark are not read
  automatically; a panel can be given its letters as a name, such as LP, and the lists use it. A route stays inside the building where
  it can and is as short as possible. Among equally short ways it follows another homerun to the same
  panel, then crosses the fewest walls, then has the fewest bends. It passes a wall above the ceiling or
  under the floor, and the mark's card says so. Homeruns on one path stay separate circuits.
  A suggested route is redrawn when the mark, the panel, a wall or a room changes, without a save, and one
  Undo takes both back. Nothing is stored until the plan is saved. On the plan the lines show their length
  and lie beside each other where they share a path; that is for the screen only.
  The card shows the panel and the route length, marked "suggested". Accept one there, or all of them in
  the wiring list or the material list. Only accepted routes count in the material list; each one ends at the panel as its own circuit, with its own rise to the panel's height.
  When the drawing does not say where a homerun runs, it counts in the ceiling. When nobody typed the
  panel's height, the one in Settings → Shared defaults counts (1.8 m to begin with), and saving the plan
  stores it. The cards and the material list mark both as "estimated" until the Designer chooses the place
  or types the height. A saved version from before this keeps its amounts; opening it in the editor shows
  what saving it again would give.
  Homeruns that run along the same path to the same panel share a conduit when their wires fit. How many
  fit comes from "Homeruns in one conduit" on the Admin's page Prices and materials → Wire and conduit: the
  most wires of that product in each conduit size. The app suggests no numbers. While the pair is ticked
  "This is a planning guess", the mark's card, the material list, the downloads and the Client's costs say that
  its counts are estimates and that an electrician must check them. It takes the next bigger
  size of the same kind of conduit when needed. Without a number, or when nothing fits, each homerun keeps
  its own conduit and the material list says why. The homeruns with the longest common path are put
  together first. The mark's card says "Shared with 2 homeruns"; the Designer can give one its own conduit
  and let it share again. Circuits and wires stay separate. The app does not check how much current the
  wires may carry, so the list says that an electrician must confirm it. Saving a plan with counted
  homeruns stores the numbers it used, so a later change in the table leaves saved and approved plans alone.
  The conduits of accepted homeruns also count their fittings: an elbow for each 90-degree turn (also down
  to the panel), a coupling for each joint on a straight part, one fitting where a conduit enters the panel,
  and a junction box where homeruns meet. The products come from the price list, in the brand and size of the
  conduit. IMC and RSC take the cheapest one of another brand when their own brand has none. Flexible conduit
  needs only its connector. Conduits bigger than 3/4" get a square pull box, six times as long as the conduit
  is wide or more. A fitting that is not in the list shows without a price. The Admin chooses set-screw or compression EMT
  fittings in Settings → Shared defaults. What the homeruns nobody accepted yet would add stands beside the
  total as "Homeruns not accepted yet". It is not in the total, the downloads or the Client's cost.
  Above the amounts, the material list says how many homerun wires are not counted yet, how long they
  are, and which homeruns have no wire.
  A homerun can also go to a panel on another floor. The Designer chooses the panel and clicks where the
  wires go through on both plans. The route on the other plan is worked out too, and the whole way counts in
  the plan with the homerun. The app asks for the height between the two floors and saves it for both. Until it
  is typed, or while the other plan has no scale or ceiling height, that homerun has no length and no price.
  The Admin and the Client see where such wires leave the floor, and the name of the other floor.
- A new scan of the same drawing keeps the saved devices and walls. Positions that differ only by a
  fraction of a pixel are the same device, so nothing is doubled.
- 3D view: the camera glides from the plan into 3D. Drag with the left button turns, with the right
  button (or Shift) slides, scrolling zooms to the pointer, and the arrow keys turn. On a touch
  screen one finger turns, two slide and zoom. A click on a device flies to its front; Escape or a
  click beside it flies back. A click on a lamp switches it and leaves the view where it is; "Zoom"
  flies to the selected or last switched lamp. The Tab key reaches the lamps, the arrow keys go from
  one to the next, and Enter switches. A short right click or a long press opens a menu:
  Look closer, Move, Whole plan. A device moves only after Move, so turning never shifts one.
  Walls, wires and devices can be added, and Escape stops the tool, as on the flat plan. A selected
  device shows its route to the panel in blue.
  It looks like the house on the landing page, and the two share the drawing of the floors and the
  wiring. Walls stand at full height and those in the way open, or they all stay at full height;
  "Look inside" goes into one room; the roof can be switched on. The view opens at night with the
  lamps on; "Night" switches to the day. "All lights" switches every lamp. This is only for looking:
  it is not saved and changes no quantity. The eight lamps nearest the viewer light the room; the
  others glow. Floors are wood, and tiles where the name of the room says that it is a kitchen, a
  pantry, a laundry, a dirty kitchen or service area, or a room with water (bathroom, toilet, C.R.,
  comfort room, restroom, wash, shower, lavatory, powder room, T&B, W.C.). A name with "bedroom" in
  it always gets wood, also "Master bedroom with bath". The Designer can choose
  another look for a room on its card (light or dark wood, light or dark tile, polished concrete,
  carpet), or use one for all rooms; it is saved with the plan, so the Client and the Admin see it
  too. Floors are only for show and are in no material list, estimate or report. The view can be
  saved as a picture, which says so, and that it is not an approved plan. The
  device models are representative, not manufacturer replicas; a device without a chosen product
  shows an unbranded one. Clients and the Admin's review have
  the same view and controls, without Move.
- Sample furniture in 3D: a room gets the furniture its name asks for (bedroom, living room,
  kitchen, dining room, bathroom or toilet, office), from the same 3D models as the furniture that a
  Designer places. The house on the landing page has them too. A room without a name, or with one that
  does not say clearly what it is for, stays empty, and so does every plan without a confirmed scale.
  A piece stands only where it fits: within the real shape of the room and clear of doors and their
  swing, windows, the panel and the devices on the walls. The same plan always gets the same furniture.
  It is on at first and can be switched off, in Layers for the Designer and on the picture for the
  Client and the Admin. It goes away by itself while something is placed, moved or drawn, and clicks
  go through it. While it shows, a note says that it is a sample and not part of the plan, and a saved
  picture says so too. It is never saved or counted, and is in no material list, estimate or report.
  When the 3D view gets slow, the furniture is the first thing that is switched off.
  A room where the Designer placed furniture gets no samples.
- Furniture: "Add furniture" in the tool bar opens 33 pieces in eight groups (bedroom, living room,
  dining, kitchen, bathroom, work, laundry, decoration), each with its plan symbol, and a search that
  also knows other words, such as "couch" for a sofa. Each piece has its usual size in meters, a 3D
  model made for VED with Blender, and a plan symbol of the same size and direction in thin gray
  lines, so a single bed, a double bed and a double deck bed look different in 2D and in 3D.
  The chosen piece goes along with the pointer in its real size. Near a wall its back goes against the
  wall, and beside other furniture it lines up; "Snap to lines and devices while drawing" in Settings
  switches that off. R turns it a quarter, a click or a tap places it, and Escape stops. With the
  keyboard, the arrow keys move it and Enter places it. The tool needs a scale that someone confirmed.
  Without one it says so and leads to the scale settings.
- A piece on the plan can be dragged, or moved with "Move" and a click. Escape puts back what is being
  dragged. The round knob in front of a piece turns it, and so do R and the buttons on its card. The card
  also changes its type, size and exact turn, copies it and removes it. What stands at a wall stays at it
  with another size, type or turn. Ctrl + C and Ctrl + V copy a piece, Delete removes it, and Undo and
  Redo work for all of this, on the flat plan and in 3D.
- Furniture is saved with the plan, also by auto save, and stays when the plan is analyzed again. The
  server keeps which piece it is, where it stands, how it is turned, and its size if someone changed
  it. It refuses anything else, and more than 1,000 pieces. A plan without furniture is stored exactly as
  before. The Client and the Admin see the furniture in 2D and 3D and cannot change it. Layers can hide
  it. Furniture is for looks only and is in no material list, price, route or report.

## Detection and processing

- Uploads run as background jobs. The development detector profile is `power80`
  (`DEVELOPMENT_SYMBOL_PROFILE`), with `lamps80` and `original56` as rollbacks.
- Offline OCR (Windows OCR or an installed Tesseract) adds words and dimension
  evidence; printed numbers never set the scale by themselves.
- Pages dominated by circuit-marker detections get a review warning instead of
  silently becoming devices.
- Optional colour wall refinement that exceeds its thinning budget keeps the
  existing proposals, marks the result partial and adds the
  `chromatic_wall_budget_exceeded` warning instead of failing the job.
- Plans for better detection on complex scans: `SYMBOL_DETECTION_IMPROVEMENT_PLAN.md`.

## Pricing and the BOM

- The editor and the estimate page show the same material list: one line for each item, its conduit
  and wire below it, and the total so far. What has no price or was not measured says so, with a
  link to set the scale, the heights or the wire.
- Prices come from the catalog, project price versions, client price uploads or
  committed item prices. Device brand/model choices use one Brand and model
  selector; exact SKUs carry their own price, and unpriced reference products stay
  "Admin price needed" so the estimate is marked partial.
- Layout-specific BOMs group rows by Lighting, Power and Data; rows with no layout
  sit under "Layout not set".
- Single-conductor wire (THHN) uses the "Conductors per route" default (3) when a
  route has no count. This is an estimating assumption, not wire sizing.
- Known lengths are priced while missing heights stay flagged as partial.
- Pricing decisions of 10 December 2026:
  1. A material missing from a client price import falls back to the VED catalog
     price; a changed product identity is never guessed.
  2. The conductor default also fills client-priced single-conductor wire, flagged
     as assumed and estimated.
  3. A route added after a client upload inherits the client's equal-rate conduit
     price. Since 26 December 2026 devices do too: a device added later, or found by a
     new analysis, gets the price from the newest client list that covers its floor and
     has one clear price for the item. A list with two different prices for it is skipped.
- Exports: supplier-style CSV and XLSX. Draft exports carry a `DRAFT BOM` status line
  and their assumptions; estimate exports carry the estimate ID, version and a
  captured-prices statement. A project-wide export also lists the finalized bid (or the
  Admin's non-binding labor preview) after the totals.

## Messaging and notifications

- Messages (`#/app/messages`) lists every conversation of a person in one place, newest first:
  about a project, or with VED's office. "All", "Projects" and "VED office" narrow the list. The
  open conversation is in the address, so Back and refresh keep it. Reading one clears its count.
- "New message" lets an Admin write to any active user. Clients and Designers get "Ask VED",
  which goes to every Admin. Replies are added to the same conversation.
- The public home page has a contact form for visitors. They have no account, so an Admin
  answers them by email from the same list. Limit: five messages per hour per user or address.
- Project messages: each project has one conversation between its Client, VED Admin and the
  assigned Designer. Nobody else can read or post; a Designer who is reassigned loses access
  at once, and the new one sees the earlier messages. A Client can write as soon as the
  request is sent. Messages are plain text (up to 2,000 characters) and can't be edited or
  deleted. The `project_messages` and `project_message_reads` tables are new: run
  `python -m app.core.schema` on an existing database.
  - "Messages" on the staff's project page opens the project's conversation on the Messages
    page. A Client reads and writes on the project's own Messages tab, or on the Messages page. New messages appear within a minute.
  - The plan editor keeps its bell, which opens the conversation without leaving the drawing.
- `/api/conversations` lists both kinds of conversation together, newest first, 30 at a time,
  with the unread count and who wrote last. Each person sees only what they could already open.
  Reading and replying stay with the two APIs above.
- Designers see what VED changed (projects, prices, shared defaults) and what it said about their
  plans, from the existing Admin activity records: under Updates on their home page and in the plan
  editor's bell. Opening an update marks it as read.

The note with a plan shows on the Admin's home page. The plan editor shows who approved or returned
a plan, and what they wrote.

## Where the older notes went

The checkpoint notes this file replaces (`docs/planning/*_2026*.md`,
`docs/CONTACT_AND_PDF_EXPORTS.md`, `docs/DEVICE_BRAND_*.md`, `docs/INBOX_UX_UPDATE.md`,
`docs/REVIEW_APPROVAL_RULES_AUDIT.md` and others), the VLM migration plans and
reports, the Codex prompts and the progress log were removed on 12 December 2026.
Read any of them with `git log --all -- <path>` and `git show <commit>^:<path>`.
