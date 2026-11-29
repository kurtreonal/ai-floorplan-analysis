# Updated VED Electrical Services ERD - 31 October 2026

Open VED-Updated-ERD-2026-10-31.drawio in diagrams.net. It contains the same four A-D parts as the supplied old ERD. All tables, individual field/key cells, crow's-foot lines and oval continuation references are native editable objects. Individual part-*.drawio.png images also reopen as editable pages. SVG files are included for scalable viewing.

## Layout and reference
The supplied ZIP is the base design. Existing part assignments, three-column structure, table widths, 24-unit rows, 28-unit headers, Arial text, grey headers, borders, existing codes and old field order are preserved. New tables are appended into the shortest existing columns. Existing tables move down only where an expanded table above them needs room. Original direct paths are retained where the expanded schema still permits them; remaining relationships use the same perimeter routing and coded continuations. Reference manuscript pages 115-116 were visually inspected for its compact tabular ERD and perimeter relationship style; its commerce tables were not reused.

## Current schema coverage
The current registered SQLAlchemy models define 51 tables, 435 fields and 93 declared foreign keys. The old ERD had 33 tables, 303 fields and 60 foreign keys. All original tables, fields and foreign keys remain represented. There are 18 added tables and 7 additional fields in existing tables.

Part A adds local_credentials, linked_identities, account_access, account_emails, email_challenges, trusted_devices, project_assignments, contact_messages and admin_activity. users gains profile_details. projects gains contact_number, service_type, service_type_other, preferred_start_date and blueprint_availability. floor_plans gains display_name. Client, Designer and Admin are roles associated with users.role_id, not separate account tables.

Part B adds floor_plan_lifecycle_events and processing_drawing_selections.
Part C adds legend_artwork and project_publications.
Part D adds material_assemblies, project_price_versions, item_price_assignments, application_defaults and plan_measurement_settings.

These are registered physical-model records, including retained compatibility/history models; their presence does not assert every table is used by every current UI workflow. This update does not add hypothetical tables for reports, notifications, resets or application JSON contents.

## Reading relationships
Each foreign key is shown once from its actual field to its referenced table, directly or through an oval bearing that table's stable code. The same code appears in the destination table header and continuation directory. PK/FK may share one field. UQ marks single-column uniqueness; composite unique constraints are retained in table-object properties and schema-metadata.json. Nullability determines optional versus required parent cardinality; a unique/primary foreign key has zero-or-one children, other foreign keys have zero-or-many children.

Only database-declared foreign keys receive relationship lines. project_publications.layout_version_ids is JSON containing application references, not a declared FK; the diagram labels it accordingly. Other geometry, pricing, intake and profile documents remain JSON fields rather than invented relational columns. interpretation_releases has no declared foreign keys and retains the original explanatory note. A physical ERD does not express publication authorization rules by itself.

## Validation
PASS: 51/51 tables, 435/435 fields, 93/93 foreign keys; all old codes/field order/column assignments retained; original 303 field styles and 33 header styles compared with the attached source; native XML and references; editable PNG metadata reopened; zero crossed relationship lines, table collisions or continuation collisions; field text fits its cells. All four previews were visually reviewed.
NOT TESTED: import in the diagrams.net application; application/API/runtime tests and live MySQL schema comparison. Schema inspection imported model metadata only and did not connect to MySQL or initialize/change tables.

schema-metadata.json contains exact current field types, nullability, primary keys, foreign keys, uniqueness and indexes. verification.json and source-manifest.json provide checks and source hashes. No application source, database record, supplied archive or earlier ERD was modified.
