# Agent Guidelines

## Content direction

- Caveria has no established fantasy theme yet; existing creatures (cave crawlers, crystal
  mites, desert wildlife) are placeholder-flavored content, not canon.
- Keep new content theme-neutral: generic materials, archetypes, and supplies — no lore,
  factions, pantheons, or named ancient civilizations — until a direction is chosen and
  this section is replaced by a short style guide.
- World structures follow this rule; see `src/Structures/README.md`.

## Pull Requests

- Mark every pull request for auto-merge once opened, when the environment supports it.
- If auto-merge is unavailable or disallowed, open the PR normally and say it needs a manual merge.

## Performance

- Benchmarks are informational: no timing assertions, no CI pass/fail thresholds. See `bench/README.md`.
- `npm run bench` covers CPU-side chunk generation, lighting, and meshing. Frame-time and heap claims need a real browser capture: use `?perfCapture=manual|scripted` (see `bench/browser/README.md`) and cite the run — captures are informational too, never CI thresholds.

## Optional world systems

- Before adding or changing a per-world option, follow the design contract and acceptance checklist in `src/features/README.md`.
- Keep disabled paths free of feature-owned imports, construction, and recurring callbacks where practical; document any shared-service or dormant-save-state cost that must remain.
- Cover enabled and disabled behavior, profile migrations, and preservation of dormant state with tests. Do not describe an off path as zero-cost without representative profiling.
