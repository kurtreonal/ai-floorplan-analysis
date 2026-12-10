# Contributing

This project is built ticket by ticket, by people and AI coding agents. The binding
rules are in [`AGENTS.md`](AGENTS.md); Claude Code also loads [`CLAUDE.md`](CLAUDE.md).
Set up a machine with [`docs/MIGRATION_HANDOFF.md`](docs/MIGRATION_HANDOFF.md).

## Ticket workflow

Work is ticket-based. For each ticket:

1. Read `AGENTS.md`.
2. Read the relevant ticket in `docs/FUNCTIONAL_SPEC.md`.
3. Read only the relevant parts of `docs/ARCHITECTURE.md` when needed.
4. Inspect the repository before changing files.
5. Implement only the current ticket.
6. Run the required verification/tests.
7. Report each acceptance criterion as `PASS`, `FAIL`, `BLOCKED` or `NOT TESTED`.
8. Continue only within an explicitly authorized sequence, after the current
   ticket passes and is published; otherwise stop.
9. Review the diff before committing.
10. Commit the completed ticket before starting the next.

Example request:

```text
Implement TICKET A1 from docs/FUNCTIONAL_SPEC.md.

First read AGENTS.md and the relevant ticket.
Inspect the repository before making changes.

Implement only A1.
Do not begin A2 or later tickets.

Run the required verification and report:
- files changed
- commands/tests run
- each acceptance criterion as PASS/FAIL/BLOCKED/NOT TESTED
- known limitations
```

For larger or risky tickets, ask first for an inspection-only plan.

## Which document wins

```text
1. Current user instruction / active ticket
2. AGENTS.md
3. docs/FUNCTIONAL_SPEC.md
4. docs/ARCHITECTURE.md
5. docs/PRE_VLM_FOUNDATION_PLAN.md for PRE0-PRE12 work
6. docs/LOCAL_VLM_MIGRATION_PLAN.md for U1-U14 work
7. docs/THESIS_SOURCE.md
```

## Hard boundaries

- Frontend uses JavaScript/JSX, not TypeScript. Backend uses FastAPI, not Flask.
- Original uploaded floor plans stay unchanged.
- AI detections need Designer review before becoming authoritative geometry.
- 2D and 3D share the same canonical geometry.
- Electrical routing rules are explicit and validated, never guessed.
- Material prices come from the database; historical estimates keep the price
  snapshot used when generated.
- Generated layouts and estimates are planning outputs that still need appropriate
  professional validation.
