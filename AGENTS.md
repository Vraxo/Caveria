# Agent Guidelines

## Pull Requests

- Mark every pull request for auto-merge once opened, when the environment supports it (for example `gh pr merge --auto`).
- If auto-merge is unavailable or disallowed, open the PR normally and say it needs a manual merge.

## Performance

- `npm run bench` runs the Node microbenchmarks in `bench/` (chunk generation, lighting, meshing). They measure CPU work only; frame-time and heap claims still need a browser profile. Do not add timing assertions or CI pass/fail thresholds to benchmarks — see `bench/README.md`.

## Optional world systems

- Before adding or changing a per-world option, follow the design contract and acceptance checklist in `src/features/README.md`.
- Keep disabled paths free of feature-owned imports, construction, and recurring callbacks where practical; document any shared-service or dormant-save-state cost that must remain.
- Cover enabled and disabled behavior, profile migrations, and preservation of dormant state with tests. Do not describe an off path as zero-cost without representative profiling.
