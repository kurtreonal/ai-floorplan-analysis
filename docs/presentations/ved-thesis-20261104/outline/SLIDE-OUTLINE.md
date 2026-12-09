# VED Electrical Services — Draft Presentation Outline

Content: revised linked VED Chapters 1–3. ANATOLENS is a guide to topics and sequence only; the VED design will be original.

Format: 22 slides, 16:9 landscape. Keep text, tables, charts, and the high-level system diagram editable.

Design: warm white and deep navy with electrical amber and restrained teal. Use large typography, clean editorial spacing, and clearly labeled evidence.

## 01. VED Electrical Services

Title slide with the full study title, all five researchers, adviser, and institution. No invented defense date or technical critic.

- AI-Driven Floor Plan Analysis and 3D Visualization System for Automated Layout and Cost Estimation
- Aldrin E. Generoso; Kurt Isaiah R. Pascua; Lester C. Pajarillo; Angelo Luigi G. Matavia; Kristian Kyle Elle P. Madridejo
- Adviser: Ms. Donnalyn B. Montallana
- BS Computer Science · Cavite State University – Bacoor City Campus · Chapters 1–3

**Source:** Chapter 1, title and introduction

## 02. Background of the Study

Explain the company workflow and the need for assisted electrical planning.

- VED prepares electrical layouts, material quantities, and preliminary cost estimates.
- Manual review must interpret symbols, dimensions, annotations, and routes across incoming plans.
- Concealed or vertical wiring and later revisions complicate measurement and costing.
- The study combines reviewed floor-plan information, 2D/3D views, routing, and material estimation.

**Source:** Chapter 1, Introduction

## 03. Problems in the Existing Workflow

Three research problems, supported by interview context rather than invented performance percentages.

- Interpretation: manually identify electrical symbols, routes, and material requirements.
- Accuracy: actual route lengths, device changes, and incomplete plans affect quantities and costs.
- Time and effort: repeated counting, measurement, and recalculation delay estimates.
- Interview context: approximately 5–10 projects/services per month; a larger multi-floor project may take 3–4 days to estimate manually. These are reported observations, not measured VED system results.

**Source:** Chapter 1, Statement of the Problem; Gabuya, personal communication, April 1, 2026; Barcelino, personal communication, September 9, 2026

## 04. Objectives of the Study

The five objectives, condensed without changing their intent.

- Identify existing floor-plan interpretation and estimation problems.
- Analyze the Client–Administrator–Designer workflow and requirements.
- Design the architecture, interfaces, database, and four system modules.
- Develop and integrate reviewed layouts, visualization, routing, costing, and outputs.
- Evaluate functional suitability, usability, and performance efficiency using applicable ISO/IEC 25010 criteria.

**Source:** Chapter 1, Objectives of the Study

## 05. Theoretical Framework

Editable high-level diagram: three actors, four modules, and shared stored data. Use separate role labels and readable module descriptions.

- User and Access Management: managed accounts, sign-in methods, and role permissions.
- Project, Floorplan, and Visualization: assigned projects, uploads or endorsed manual plans, shared 2D/3D layouts.
- AI Analysis and Detection: advisory visual proposals and Designer correction.
- Electrical Routing, Cost Estimation, and Reporting: measured routes, BOMs, captured prices, PDF outputs.
- Client submits requests and reads associated published outputs. Admin manages assignments and publication. Designer edits assigned work. MySQL retains authorized project data.

**Source:** Chapter 1, Theoretical Framework and module descriptions

## 06. Significance of the Study

Five beneficiaries and their intended benefit; avoid claiming proven time savings.

- VED: organized planning and material-estimation records.
- Designers: reviewable plans, synchronized views, routing, and product choices.
- Administrators: accounts, assignments, pricing, review, and publication oversight.
- Clients: clearer published layouts, costs, and downloadable outputs.
- Future researchers: a reference for reviewed floor-plan and estimation workflows.

**Source:** Chapter 1, Significance of the Study

## 07. Time and Place of the Study

A readable timeline and location note, following the corrected schedule.

- January–April 2026: literature, consultation, requirements, and workflow analysis.
- May 2026: interface prototyping. September Week 1: scheduling reference for diagrams whose original creation date is uncertain.
- August–November 2026: development and integration; October–November additions extend the managed workflow.
- Formal evaluation and remaining acceptance work are planned.
- Development: San Nicolas 3, Bacoor. Documentation: Villa Esperanza, Molino 2, Bacoor. Consultation: CvSU–Bacoor and VED Electrical Services.

**Source:** Chapter 1, Time and Place; Chapter 3, corrected Gantt and sprint discussion

## 08. Scope and Limitations

Supported capabilities and material limits in two clear groups.

- Scope: supported residential and small commercial plans; JPEG/PNG/PDF uploads; reviewed or endorsed manual layouts; shared 2D/3D workspace; routing, BOMs, estimates, and PDFs.
- Access: Designer drafts stay private; Clients see associated Admin-published outputs.
- Limits: no direct DWG or hard-copy upload; source quality, missing dimensions, and concealed routes require review.
- Material planning only: labor, full electrical design/code certification, and permit-ready plans are outside scope.
- Production VLM acceptance and formal respondent evaluation remain pending.

**Source:** Chapter 1, Scope and Limitation of the Study

## 09. Related Foreign Literature

Five reviews from Chapter 2, one concise contribution each.

- Xu et al. (2025): floor-plan analysis tasks and the need to integrate detection, segmentation, and recognition.
- Brozovsky et al. (2024): digital technology adoption across architecture, engineering, and construction.
- Karadimos and Anthopoulos (2024): taxonomy of machine-learning methods for construction estimation.
- Sepasgozar et al. (2022): BIM and digital practices for cost management.
- Jafary et al. (2026): AI/ML integration with BIM-based quantity and cost estimation.

**Source:** Chapter 2, Related Foreign Literature

## 10. Related Local Literature

Five local sources as reviewed in the manuscript; do not frame the orders as legal advice.

- Santos and Jocson (2024): AI adoption, data readiness, and workforce needs in Philippine construction.
- DPWH DO 01 (2023): structured construction-material price data.
- DPWH DO 49 (2024): institutional price-data preparation, validation, and publication.
- DPWH DO 125 (2025): consistent material-price, labor-rate, and equipment-rate references.
- Mata et al. (2024): system quality, interfaces, and acceptance of BIM in Philippine AEC.

**Source:** Chapter 2, Related Local Literature

## 11. Related Foreign Studies

Five implemented research examples and their relevance, without transferring their results to VED.

- Jakubik et al. (2022): human review of uncertain floor-plan detections.
- Yan et al. (2025): BIM electrical connectivity and cable-routing integration.
- Abdelsalam et al. (2026): traceable BIM quantities and construction-cost matching.
- Chang et al. (2025): connecting raster floor-plan recognition with 3D reconstruction.
- Ekeke et al. (2025): symbol recognition and graph-based wiring design.

**Source:** Chapter 2, Related Foreign Studies

## 12. Related Local Studies

Five Philippine examples relevant to web estimation and spatial routing.

- Sampang et al. (2024), Web-Concise: web material listing, quantities, and estimation.
- Beloso and Silva (2023), BIM Cost Calculator: explicit parameters for BIM-service costing.
- Lucagbo et al. (2026): Java construction-material estimates and independent quantity/cost validation.
- Gorro et al. (2024): computer vision with obstacle-aware A* pathfinding.
- Saladaga et al. (2026): localized browser-based material estimates and print-ready outputs.

**Source:** Chapter 2, Related Local Studies

## 13. Comparison of Related Foreign Studies

Editable five-row table: short study name, author/year, method, and contribution. Preserve all five studies from Table 1.

- Human-in-the-loop floor plans | Jakubik et al., 2022 | HITL detection | Expert review for uncertain symbols
- Electrical BIM design | Yan et al., 2025 | BIM and cable routing | Connected electrical workflow
- AI-assisted cost estimation | Abdelsalam et al., 2026 | Design science research | Quantities and cost matching
- Raster-to-3D reconstruction | Chang et al., 2025 | Computer vision and 3D | Linked 2D recognition and 3D
- Symbol and wiring automation | Ekeke et al., 2025 | Attention and graphs | Recognition with wiring generation

**Source:** Chapter 2, Table 1 and continuation

## 14. Comparison of Related Local Studies

Editable five-row table mirroring the foreign comparison, with concise text from Table 2.

- Web-Concise | Sampang et al., 2024 | Web development | Local quantity/cost summaries
- BIM Cost Calculator | Beloso and Silva, 2023 | Survey and parametric tool | Explicit BIM-service parameters
- Java cost estimator | Lucagbo et al., 2026 | Development and validation | Estimates checked against BOQs
- Indoor pathfinding | Gorro et al., 2024 | YOLOv8 and A* | Vision with obstacle-aware routing
- Web material calculator | Saladaga et al., 2026 | Waterfall and evaluation | Saved estimates and print outputs

**Source:** Chapter 2, Table 2 and continuation

## 15. VED and the Reviewed Systems

Editable feature matrix from Chapter 2 Table 3, preserving S1–S10 and VED. Use exact source marks rather than guessing other systems' capabilities.

- Rows: floor-plan detection; electrical symbol recognition; routing; wire/conduit length; quantity takeoff/BOM; cost estimation; 2D editing; 3D visualization.
- Columns: S1–S10 and VED. The source matrix is preserved in comparison-matrix.json.
- Visible note: compared features are those reported in the reviewed studies; an unmarked entry does not prove a feature is absent, and the matrix does not demonstrate measured VED superiority.

**Source:** Chapter 2, Table 3 and S1–S10 legend

## 16. Research Gap and VED's Contribution

Explain the project-specific integration need without unsupported novelty or superiority claims.

- The reviewed work addresses detection, BIM, visualization, routing, or estimation in different contexts.
- VED needs one controlled workflow joining Designer-reviewed layouts, route lengths, stored prices, and saved material estimates.
- Client requests, Admin assignment and publication, endorsed manual drawing, and private conversations support the company's process.
- The contribution is this VED workflow integration; its accuracy and user acceptance still require independent evaluation.

**Source:** Chapter 2, relevance discussions and synthesis; Chapter 1, scope

## 17. Methodology: Adapted Scrum-Based Agile

Editable cycle or six-step process, with implementation and evaluation status distinguished.

- Plan → Design → Develop → Test → Deploy → Review; feedback returns to the backlog.
- Six sprint boards cover discovery, architecture, foundations, integration, quality assurance, and reporting/evaluation.
- Implemented: managed roles, reviewed layouts, routing/costing foundations, current workflow additions, and PDF downloads.
- Planned: production VLM acceptance, formal testing documents, full regression, and respondent evaluation.
- Local development is documented; a completed public end-to-end deployment is not established.

**Source:** Chapter 3, Method, six phases, and sprint descriptions

## 18. Materials and Development Environment

Separate hardware and software, with only verified device details.

- Primary device: Ryzen 7 7435HS, 16 GB RAM, RTX 3050 Laptop GPU, 512 GB NVMe, Windows 11.
- Support devices: Intel i3-1115G4/8 GB and Dell Latitude 5300 with i3-8145U/8 GB.
- Frontend: React/Vite, React-Konva, Three.js/React Three Fiber, React-PDF.
- Backend/data: Python, FastAPI/Uvicorn, SQLAlchemy/PyMySQL, MySQL.
- Analysis and checks: OpenCV, Pillow, pypdfium2, YOLO baseline, local multimodal development interfaces, Vitest and Python tests.

**Source:** Chapter 3, Materials

## 19. Proposed Participants

Readable native table or chart with all proposed groups, counts, percentages, and their role in evaluation.

- VED personnel: 3 — 13.04% — operational and workflow assessment.
- IT professionals: 10 — 43.48% — technical system assessment.
- Clients: 10 — 43.48% — relevant Client interfaces and published outputs.
- Total: 23 proposed respondents; purposive sampling.
- Formal system evaluation has not yet been conducted.

**Source:** Chapter 3, Participants, Table 4, Sampling Technique

## 20. Planned Evaluation and Statistical Treatment

Editable formulas and the complete five-point scale, labeled as planned procedures.

- Evaluate applicable functional suitability, usability, and performance efficiency criteria.
- Percentage: P = (f/n) × 100; n is the relevant valid-response total.
- Weighted mean: x̄ = Σ(fᵢxᵢ)/N; N is the total valid responses for the item.
- 5: 4.50–5.00 Excellent; 4: 3.50–4.49 Very Good; 3: 2.50–3.49 Good; 2: 1.50–2.49 Fair; 1: 1.00–1.49 Poor.
- No final respondent ratings, AI accuracy, or acceptance findings are asserted.

**Source:** Chapter 3, Review, Statistical Treatment, Table 5

## 21. Key Features of VED

Group current features into four clear workflow areas rather than a crowded feature dump.

- Project access: Client requests and files, Admin assignment, and selected publication.
- Shared workspace: uploads or endorsed manual plans, reviewed 2D/3D layouts, source artwork, device choices, and batch editing.
- Material estimates: measured route proposals, BOMs, captured prices, explicit missing quotes, and PDF downloads.
- Coordination: review comments, shared defaults, project archiving, and participant-restricted private conversations.

**Source:** Chapter 1, module descriptions and scope; Chapter 3, Develop

## 22. Thank You

Simple closing slide with VED Electrical Services and Questions.

- Questions?

**Source:** Presentation closing
