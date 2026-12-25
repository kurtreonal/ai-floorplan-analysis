# UI redesign: build plan

The owner approved the final design on 24 December 2026. This file turns it into tickets.
The design itself (68 screens, light, dark and phone, with motion) is on a private design
canvas that the owner has. Nothing here changes prices, routing, permissions or project data.

## Rules for every screen

1. One main action per screen, as the only orange button.
2. The top of the page says where the project is and what to do next.
3. Rare or advanced things sit behind a tab or a "More" menu. Nothing is removed.
4. Plain words, and project names instead of id numbers.
5. Every screen is built from the parts in `frontend/src/components/ui/`.
6. Colors come from the theme names (`bg-background`, `text-muted-foreground`,
   `border-border`…), never from color codes. Each name has a light and a dark value in
   `frontend/src/index.css`.
7. Text is at least 14 px and buttons are at least 44 px tall. The plan editor may use 36 px
   buttons.
8. Motion takes 120 to 250 ms in the app, never loops, and stops with "reduce motion" on.
   Amounts and quantities never count up. The one exception is loading: its animation repeats
   for as long as something is on its way.
9. A page fills the window up to 1,900 px. From 1,680 px wide (`wide:`), lists, forms and
   tasks sit side by side instead of leaving the right half empty. Running text stays short.
10. Whatever loads shows `Loading` or `PageLoading` from `components/ui/loading.jsx`, never
    only a line of text.

## What it is built with

- React (JavaScript), Tailwind CSS and shadcn/ui parts copied into `components/ui/` as our own
  files. Radix supplies the keyboard and focus behavior of menus, tabs and dialogs.
- Checkbox, switch, select and label are the browser's own controls with VED styling, so
  forms stay simple to use on a phone and simple to test.
- Icons: Google Material Symbols (Apache 2.0), drawn by `components/ui/icon.jsx`. Only the
  icons in use are copied into `components/ui/iconPaths.js`. Electrical symbols on plans do
  not change: they come from the approved VED legend.
- Motion: Tailwind transitions and `tw-animate-css`.

## Tickets

| Ticket | Work | Needs | Status |
|---|---|---|---|
| U1 | Theme, shared parts, icon set, motion settings | – | Done 24 December 2026 |
| U2 | Sign-in and forgot password: one page, one step | U1 | Done 24 December 2026 |
| U3 | Register with a form or Google; an Admin activates the account. Adds one table | U2 | Done 24 December 2026 |
| U4 | Landing page with a sample plan to try | U1 | Done 24 December 2026, then changed (see below) |
| U5 | Menus and profile menu; old links still open. Messages in one place | U1 | Done 24 December 2026 (see below) |
| U6 | Project page: progress, next step, tabs | U5 | Done 24 December 2026 (see below) |
| U7 | Home for Admin and Designer | U5 | Done, 24 December 2026 |
| U8 | Client pages, including phone | U5 | Done 24 December 2026 (see below) |
| U9 | Prices and materials, People, Settings | U5 | Done 24 December 2026 (see below) |
| Reviews | The Admin's Reviews: a list, and one page for each plan with its drawing, devices, cost and the decision. Adds one read-only address to the server | U9 | Done 25 December 2026 |
| U10 | Plan editor and 3D view, the read-only 3D view of the Client and the Admin, and the material list | U5 | Done 25 December 2026 (see below) |
| U11 | Remove the old icon package and unused CSS; walk every role once more | all | Done 25 December 2026 (see below) |

U3 is the only ticket that changes the server. T6.1 (placement rules screen) comes after U5,
because it adds an Admin screen.

### U4 after the owner saw it

The owner found the first home page too simple and too cartoonish, and asked for the menu link
motion of their own portfolio. So it now differs from the design canvas:

- the opening is dark, with a furnished house in real 3D in place of the drawn one;
- the devices are the app's own models, and can be seen up close;
- five bars with the section's name cross the page when a menu link is chosen;
- the sign-in pages show a picture of the same house.

The code is in `frontend/src/features/landing/`: `house.js` (sizes, devices, wiring),
`houseModel.js` (the 3D shapes), `HouseCanvas.jsx` (the scene, loaded only when needed) and
`House3D.jsx` (the picture, the light and turn buttons). Every surface there is of one simple
kind on purpose: other kinds froze the page for seconds while the browser prepared them.

### U5: differences from the design

- The notices from VED that used to be in the bell had a menu item of their own, Updates, until
  U7 moved them to the Designer's home page.
- Your account does not show the phone number and the location. No API sends them to the person
  they belong to, and U5 does not change the server.
- Pages that are not rebuilt yet (prices, People, settings forms) keep their old inside under
  the new menu and headings. U9 rebuilds them.

New shared parts: `PageHeading`, `PageSection` and `TabsNav` in `components/ui/`, and
`refreshMenuCounts()` in `components/useMenuCounts.js`, which a screen calls after a change that
the menu counts.

### U6: differences from the design

- A new request has the tabs too. A quotation and a site visit can come before a Designer is
  assigned, so they need a place from the start.
- The total of a final bid shows after it is saved, not while typing: the server does the
  calculation, and the page keeps no second one.
- A plan's row stays in place while the page loads its list again (`usePlanReading.js`). Rebuilding
  it lost a "Try again" that was pressed right after "Stop".

`projectSteps.js` decides the progress bar and the next step card from the stage the server
returns. The tabs are `OverviewTab`, `RequestTab`, `PlansTab`, `CostsTab`, `VisitsTab` and
`HistoryTab` in `features/projects/`; they replace the panels the old page stacked.

New shared parts: `FormField` and `ChoiceGroup`, `FormDialog` and `ConfirmDialog` in
`components/ui/`, `lib/useSend.js` (one send at a time, with its error) and `lib/focusBack.js`
(the keyboard returns to the button that opened a dialog).

### U7: differences from the design

- The Designer's second tab is "Waiting for others", not "With VED": those projects also wait for
  the Client, or for the software to read a plan.
- The Designer's home has an Updates button beside the title. The panel it opens is the one from
  the plan editor; U10 gave it its new look.
- A message from a Designer in a project says "Read the message from…" to an Admin, because the
  Designer usually writes to the Client.
- "Publish the final bid" on the home page only opens the Costs tab. Nothing is published there.
- More than three messages, or more than three new accounts, become one task. More than eight
  tasks show the first eight and a "Show more" button.
- The list is sorted by name, and its tabs replace the old status filter. Sorting by last update
  is gone; the home page puts what waited longest first.

`workRows.js` turns every project into one line (step, who it waits for, what they do) from the
rules in `projectSteps.js`. `homeTasks.js` adds messages, new accounts and the first setup. The
pages are `HomePage.jsx`, `ProjectsPage.jsx` and `NewProjectPage.jsx` in `features/projects/`. The
old client list is gone: its links open Projects with the Client's name in the search, and a
Client account is deleted in People.

New shared parts: `lib/useLoaded.js` (loads a page, and again when someone returns to it after a
minute) and `lib/leftNote.js` (one line that the next page shows once).

Found on the way: the "?" of the help button in the plan editor was dark on dark. U10 moved the
help into the plan's menu.

### After the owner tried U7

The owner found four faults on 24 December 2026. All four were fixed before U8:

- **Wire and conduit** (part of U9) was one long form with a wall of checkboxes per wire. It is
  now a searchable table, one line per wire. Add and Edit open a panel at the side, with search
  in every product list. The conduits a Designer may pick are searched and ticked in one list.
  Each pair is saved from its own panel, and leaving with unsaved changes asks first. If someone
  else changed the pairs meanwhile, what was typed stays and the newest pairs are loaded.
- **Loading.** A quick answer shows nothing. A slower one shows gray shapes in the place of the
  content, with a light that crosses them. After four seconds a line says that it is still
  working, beside a wire that carries a pulse to a lamp. The plan editor and the 3D view show
  the larger wire. `index.html` holds the same wire for the moment before the app itself has
  loaded. With "reduce motion" on, everything stands still and the text stays.
- **Big screens.** Rule 9. Home puts the other projects beside the tasks, Projects adds the
  location, New project has three fields in a row, and Messages, Your account and Settings use
  the full width.
- **Re-analyze** was hidden in the plan's More menu since U6. It is a button on the plan's row
  again, and asks before it starts.

On a phone, the project list now shows the step under its bars, because the word was cut off.

New shared parts: `combobox.jsx` (one choice with search), `side-panel.jsx` (a form at the side),
`loading.jsx` and `lib/matches.js` (the word search).

### U8: differences from the design

- After sending, a new request opens the project's own page with a short note, instead of a third
  step. Back then goes to My projects, not to the empty form.
- "Site visits" on My projects lists booked visits only. Free times are on each project's Visits
  tab, because they belong to a project.
- The final bid is compared with the budget in words ("within your budget"), without an amount:
  the server does not send that difference, and the page keeps no second calculation. Under a plan,
  the amount is the server's own. While prices are missing, only "over your budget" is shown.
- Every tab has its own address (`#/app/projects/15/visits`), so refresh and Back work. The Plan
  tab keeps the full plan and its materials after the answer.
- A device without a picture in the legend shows a letter, and the list under the drawing says
  what each letter means. It was a "?" for all of them.
- "Zoom in" stands beside 2D and 3D, because on the drawing it covered devices.
- The controls of the 3D view stand above and below the model, only for a Client. On a phone they
  covered most of it.

`clientSteps.js` decides the five steps, the next step card and the line on My projects from the
stage and `can_decide`, which the server returns. The pages are `ClientHome.jsx`,
`ClientProjectPage.jsx` (with `ClientTabs.jsx`, `ClientPlan.jsx`, `ClientCosts.jsx` and
`ClientDecision.jsx`), `ClientRequestPage.jsx` and `ReturnedRequest.jsx` in `features/projects/`.

While a form is being sent, its button takes `aria-disabled` instead of `disabled`, so the
keyboard keeps its place. The form itself ignores a second press.

Found on the way: the 3D view takes a plan without a scale to be 40 m long and draws devices at
their true size on it, so on a small plan they are hard to see. Since U10 a device far from the
camera shows as a sign that keeps its size.

### U9: differences from the design

- The price table has no "Last changed" column and no "since" date: `GET /api/admin/materials` sends
  no date, and U9 does not change the server.
- A blocked account leaves the People list, because the server lists active accounts only. It can't
  be unblocked in the app. The form says so before the Admin saves it.
- New accounts is a tab of People with an address of its own (`#/app/admin/users?show=new`). It
  opens first while someone waits.
- Settings opens at Bid rates, which has a page of its own. Its example amount is made up and says
  so; the server still calculates every real bid.
- Shared defaults shows each group as one sentence. Change opens that group only, and saves only
  its values.
- Symbol labelling starts with a table of sets, because there is more than one. The design showed
  one open set.
- On a scan, boxes with a name are blue and the selected box is orange. A suggestion shows its
  score, not a percentage: the score is not a tested chance of being right.
- The bar above a sheet always has the same height, so the drawing does not jump under the mouse.
  On a narrow page the bar stands below the sheet.

A Designer had no names to choose from in Symbol labelling: the page read a list that only an Admin
may open, and hid the refusal. It now reads the list of symbols that Designers may use.

The pages are in `features/admin/`: `AdminMaterialCatalog.jsx`, `AdminAssemblies.jsx`,
`AdminLegendPanel.jsx` and `AdminWiringPairs.jsx` (each with its own side panel), `PeoplePage.jsx`
with `NewAccounts.jsx`, `AdminSettings.jsx` with one file for each part, and `LabellingSetPage.jsx`
with `LabellingSheet.jsx`. The admin pages say what was saved themselves, so the general note in the
corner stays quiet there.

New shared parts: `table.jsx`, `list-search.jsx` and `file-pick.jsx` in `components/ui/`,
`lib/saveFile.js` and `lib/showCurrent.js` (brings the open tab of a sideways row into view).

Found on the way:
- The Reviews page had an approved design but no ticket. The owner put it before U10; see below.

### Reviews: differences from the design

- The page shows exactly the version that was sent, also when the Designer has saved a newer one
  since. "Open the full plan" opens the newest one, and the page says so when they differ. This
  needed one new address on the server, `GET /api/admin/draft-submissions/{id}/plan` (Admin only,
  changes nothing), and the material list in the answer of `.../bom`.
- "The software was unsure" lists the devices with a detector score under 0.70 (`UNSURE_BELOW` in
  `reviews.js`), lowest first. It is only a choice of what to point out: the detector already drops
  everything under 0.50, and no device is hidden or changed. The page shows the score, never a
  percentage. A plan without such devices has no such part.
- The total wiring length is left out. The lengths of wire and conduit are in the material list.
- When a site visit is needed and none is completed, "Approve" can't be pressed and the page says
  why. The server makes the same check. Returning a plan is always possible.
- A returned plan leaves the list, so its page can only be read until the Admin goes away from it.

The pages are `ReviewsPage.jsx`, `ReviewPlanPage.jsx` and `ReviewDecision.jsx` in `features/admin/`,
with their words and sums in `reviews.js`. The drawing and the cost table are the ones the Client
gets (`ClientPlan.jsx` and `MaterialTable` in `ClientCosts.jsx`), so the Admin reads what the Client
will read. Each plan has an address (`#/app/admin/reviews?plan=…`), and "Review the plan" on the
Admin's home opens it.

Found on the way: a plan counts only the devices of its own layout type. A switch drawn on a Power
plan is on the drawing but not in the material list, and no screen says so
(`excluded_device_groups` in `draft_bom_service.py` has the number).

### U10: differences from the design

**Around the drawing**

- The bell stays beside the plan's name. The panel it opens, which is also the Updates panel of the
  Designer's home, has the new look: Changes, Comments and Messages, and a dot at what is new.
- "Rename this plan" and "What the plan shows" are two items in the plan's menu, and "Main menu" is
  there as well.
- The right card also opens for scale and heights, paper, products and material choices, instead of
  a dialog. "Find another device" and "Draw a wire" work the same way.
- While the scale or the heights are only an estimate, a button beside the view buttons says so:
  "Set the scale", "Check the scale" or "Check the heights".
- "Send for review" with devices that still need an answer asks first, and offers "Send anyway".
- There is no CSV of the material list in the editor, only Excel and PDF.
- The full price table opens over the drawing, with "Back to the plan".
- On a phone the drawing tools sit at the bottom, a card covers less than half of the screen, and
  the plan's name keeps a row of its own.

**Devices, walls and wires**

- "Also change the N others like it" is a check mark in the device's card. It is on by default, and
  off while the software is asking about one device. "Not a device" is one of the answers.
- Scores are shown as "Score 0.58", never as a percentage. The length of a route is a length "on
  the plan", and is left out when the plan has no scale.
- The check of the wiring is part of the Wires list. A line in the material list names the device
  types that the plan's layout type leaves out.
- By keyboard: choose a tool, go to the plan with Tab, then the arrow keys move the mark and Enter
  places it. "Add a … in the middle" does the same for one item. The frame around the plan shows
  only for people who use Tab.
- "Show" zooms to 100 % at most, so that the room stays in view. A device that already shows does
  not make the plan jump.

**3D**

- From afar a device is a sign; close to it the app's own 3D model shows.
- There are two more layers, "Roof" and "See through the walls". "See the whole plan" leaves a room.
- Alt and drag moves a device on a wall up or down. Walls and wires drawn in 3D get the same usual
  sizes as in 2D; exact values are set in the item's card.
- The Client's plan and the Admin's review use the same 3D view without the tools
  (`PlanView3D.jsx`). On a phone its buttons are under the plan.

**Material list.** The design had no screen for the price table or the estimate page. Both now use
one table (`CompactBOMTable.jsx`) with one line for each item, its conduit and wire below it, and a
link to whatever is still missing. On a phone the numbers of an item stand under its name.

Found on the way: "Retry" on the older pages was white on cream, because an old color name had
changed its meaning. It is readable again.

The editor is `DemoInterpretationPage.jsx` with its parts in `features/detection-review/editor/`:
`usePlanEditor.js` holds the draft and every change to it, and the cards, lists, bars and dialogs
only show it. The 3D view of the editor is `DraftRoomPreview.jsx`, on the shared parts in
`features/viewer-3d/`. The server did not change.

### U11: cleanup and the last walk

- The old icon package is gone. Every icon is a Google Material Symbol from
  `components/ui/iconPaths.js`.
- The frame of every page (menu, margins, focus ring, tick boxes) is in `index.css` and
  `ProtectedAppPage.jsx`. Moving it there made error texts red again: an old rule had painted
  them black on beige.
- "List of devices" in a plan's More menu opens the plan editor with that list
  (`…/interpretation/{run}?measure=devices`). It used to open an older page, which is empty for
  every plan that is read today.
- The keyboard's focus ring is light on black areas and black buttons (`on-ink` in `index.css`).
  It was black on black on the next-step card, the home page and the Client's 2D/3D switch.
- The messages after saving, the PDF buttons, "What the Client sees" on Materials and cost and
  the budget line have the new look and plain words. "Stop" no longer says that a reading was
  accepted.
- An old link to the found devices, the saved 2D layout or the saved 3D view says where these are
  now, with a button to the project's plans. A project that still has data of that kind sees the
  older page as before.

What is left of the old look: those three pages, their routing panels and the saved estimates of
older projects. Only they use `components/workspace.css`. Nothing in today's app can fill them
(panel audit A-02), so the owner decides whether they go.

Every page was compared with the version before the move, in light, dark and at phone width. Only
the parts named above look different.

Then each role's save buttons were pressed on a test copy with made-up data, because a page can
look right and still not save. That found three faults, all fixed:

- a plan without a name of its own could not be renamed (since U6);
- "Remove" for the client's price list asked in the browser's own question box. It is now a
  dialog of the app, which also shows a problem;
- the sentence above the material list told the whole project that it "has no layout type yet".
  It now says that each plan lists the materials for its own layout type, and when devices of
  another type are left out.

Not tried there: the codes by email and Google sign-in, which are off on the test copy, and
"Reset the workspace".

## Server data that is ready but not shown yet

| Data | Where | Shown by |
|---|---|---|
| Note sent with a plan; who approved or returned it, and when | `.../floor-plans/{id}/submission`, `/api/admin/draft-submissions` | U7 (the note on the Admin's home), Reviews, U10 |
| A Client's visits and project timeline | `/api/client/projects/{id}/site-visits`, `/timeline` | U8 (the Visits and History tabs) |
| Who returned a request, and when | `/api/client/projects`, `/request` | U8 (My projects and the returned request) |
| All conversations in one list | `/api/conversations` | U5 |
| Date of the last password change | `/api/auth/methods` | U5 |

## Every ticket is finished when

- frontend lint, tests and build pass, and tests that look for old labels are updated in the
  same ticket;
- the changed screens are opened for each role that uses them, in light, dark and at phone
  width, and compared with the design;
- they work by keyboard and with "reduce motion" on;
- every new package, icon, picture or font is in `THIRD_PARTY_NOTICES`;
- U3 also has a full isolated backend run, and tests that a registration can never become an
  Admin or a Designer.
