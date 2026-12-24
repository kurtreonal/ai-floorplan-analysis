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
   Amounts and quantities never count up.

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
| U8 | Client pages, including phone | U5 | Not started |
| U9 | Prices and materials, People, Settings | U5 | Not started |
| U10 | Plan editor and 3D view | U5 | Not started |
| U11 | Remove the old icon package and unused CSS; walk every role once more | all | Not started |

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
- Pages that are not rebuilt yet (Client pages, prices, People, settings forms) keep their old
  inside under the new menu and headings. U8 and U9 rebuild them.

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
  the plan editor and still has its old look; U10 rebuilds it.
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

Found on the way, for U10: the "?" of the help button in the plan editor is dark on dark.

### Until a screen has its own ticket

The old CSS keeps working. Its color names (`--ink`, `--paper-line`, `--orange`…) point to the
new theme, so screens that are not rebuilt yet already use the new colors in light and dark.
Each ticket deletes the old CSS of the screens it rebuilds.

## Server data that is ready but not shown yet

| Data | Where | Shown by |
|---|---|---|
| Note sent with a plan; who approved or returned it, and when | `.../floor-plans/{id}/submission`, `/api/admin/draft-submissions` | U7 (the note on the Admin's home), U10 |
| A Client's visits and project timeline | `/api/client/projects/{id}/site-visits`, `/timeline` | U8 |
| Who returned a request, and when | `/api/client/projects`, `/request` | U8 |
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
