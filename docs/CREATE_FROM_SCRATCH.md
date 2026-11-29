# Projects without an available floor plan

Admin must choose floor-plan availability when creating or endorsing a project:
Available now, Will be provided later, or Unavailable — create from scratch.
Availability and optional instructions for the assigned Designer remain editable
in project details and the assignment form. Instructions appear in the Designer's
project page and plan workspace.

A Client can submit a new project request without a file when the plan is not
available. Admin confirms the Designer and selects Unavailable to enable a blank
drawing. Clients can still send a file later through their existing project.

The assigned Designer adds a floor, selects Create from scratch, enters the
planning width and length in mtrs, and chooses the layout types. This opens the
existing wall, room, device and wiring editor. Saved drawings use the existing
3D, BOM and Admin review workflows. Shared Admin height and material defaults
apply. These are planning drawings, not professionally approved designs.

`POST /api/projects/{project_id}/manual-floor-plans` requires an assigned Designer,
an active project, Admin endorsement and Unavailable status. The request includes
a UUID for retry safety, the floor ID, dimensions and layout types. It creates an
explicit manual drawing with an empty candidate envelope and generated blank
reference; it does not invoke a detector or claim AI results. Re-analysis is
disabled for these manual plans. Changing availability preserves saved drawings.

Instructions and retry identities use the existing assignment intake JSON;
there is no schema migration or new dependency. Original uploaded files are
unchanged. Temporary validation records and generated files are rolled back and
removed after verification.
