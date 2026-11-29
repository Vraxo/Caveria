# Agent Guidelines

## Pull Requests

- Every pull request should be marked for auto-merge once opened.

## Optional world systems

- Before adding or changing a per-world option, follow the design contract and acceptance checklist in `src/features/README.md`.
- Keep disabled paths free of feature-owned imports, construction, and recurring callbacks where practical; document any shared-service or dormant-save-state cost that must remain.
- Cover enabled and disabled behavior, profile migrations, and preservation of dormant state with tests. Do not describe an off path as zero-cost without representative profiling.
