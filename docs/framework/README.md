# Theoretical framework

`ved-theoretical-framework.png` is the current theoretical framework (manuscript
Chapter 1, Figure 1), supplied on 10 December 2026. It replaces the earlier
five-module versions and their draw.io sources (`revision-2/`, `revision-3/`,
`docs/Theoretical Layout.png`), which remain in Git history. No editable source
file for this version is stored here.

![Theoretical framework](ved-theoretical-framework.png)

## Modules

The figure groups the system into four modules, matching Chapter 1 (paragraph 92 and
module paragraphs 96–99 of the 4 November revision):

1. User and Access Management
2. Project, Floorplan, and Visualization
3. AI Analysis and Detection
4. Electrical Routing, Cost Estimation, and Reporting

The MySQL database stores and returns data for the whole system. The Internet cloud
stands for web access, not cloud AI inference.

## Actor flows

| Actor | To the system | From the system |
|---|---|---|
| Admin | Manage access, approved legends and material prices (drawn to the system boundary) | Record and update status |
| Client | Sign in and request access; request saved 2D/3D layout; request stored cost estimate | Access result and read-only permissions; authorized layout (view only); cost breakdown and total (view only) |
| Designer | Sign in and request access; manage projects and upload plans; open, confirm, edit and save layout; generate estimate and export report | Access result and permissions; saved projects and validation results; detected walls, symbols, review status and 2D/3D layout; wiring and conduit routes with lengths; cost breakdown and generated report |

## Known issues in this version

Found while comparing the figure with the panel's revision list and the manuscript
text. The figure is a raster, so each needs an edit in the original drawing tool.

- **Panel item 12 is still open.** The Admin arrows end at the system boundary, not at
  a specific module; the panel asked to show which module the Administrator uses.
- **Client cost arrows point the wrong way.** "Request stored cost estimate" points
  from the module to the Client, and "Cost breakdown and total – view only" points from
  the Client into the module.
- **Title.** The system box still shows the old title; panel item 1 changes it to
  "Project Management System with AI-Driven Floor Plan Analysis and 3D Visualization
  for Automated Layout and Cost Estimation for VED Electrical Services".
- **Client scope.** The manuscript (paragraphs 75, 97, 107) gives the Client project
  requests, file submission, messaging with the Administrator and PDF downloads; the
  figure shows only viewing.
- **Typo.** "MANAGEMENTMODULE" is missing a space.
