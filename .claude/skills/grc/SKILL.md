---
name: grc
description: Resumes work on the agentic-grc platform across sessions — reads the canonical docs (foundation, graph, architecture, domain), then presents a fixed menu (understand foundation/architecture, understand graph model, add a feature, fix a bug, know current status, something else) and routes from the reply. Status/tracker/git are only loaded if "know current status" is picked. INVOKE at session start, after a context reset, or when asked "where were we"/"what's next".
---

# grc — Session Resume

Load this first when starting or resuming a session on this platform with no prior context. It reads the canonical docs once, shows a fixed menu with no summary or commentary, and routes from whatever the reply picks — including, if asked for, the status report the old version of this skill used to print unconditionally.

This skill does not read or synthesize `.design/plan.md` — that document is phase-sequencing detail for whoever is actively planning a phase, not session-resume context. If a task genuinely needs the plan's phase sequencing, read it separately at that point.

## The canonical docs (in reading order)

Each has one job — don't look for status in the spec doc, or a schema in the tracker:

1. **`.design/foundation.md`** — the capability specification: what this platform is, the 7-layer operating model (persona + capabilities), the two central assets and how they're monetized, and the requirement tables. Sets context. **Carries no build-status.**
2. **`.design/graph.md`** — the ground-truth graph schema (nodes, relationships, feeds, traversal patterns). This is the full schema reference — there is no separate summary skill; read this doc directly for entity/relationship detail.
3. **`.design/architecture.md`** — the software layers and components (Presentation / API / Agents / Ingestion / Foundation / Data) built around the graph.
4. **`.design/domain.md`** — the DDD model layered over the graph and architecture: Bounded Contexts, Entities, Value Objects, Repositories, Specifications. Read this before designing a module or aggregate.
5. **`.design/track.md`** — the single build tracker (consolidated from the former `track.md`+`track-platform.md` split on 2026-11-15). Organized by the **three MVP pillars `foundation.md` §1–§3 name** (Catalog, Operational Context, Intelligence), each scaffolded onto the JTBD layers from `foundation.md`'s own operating-model table, plus a standalone **Onboarding** section (cross-cutting, §0) and a **Not MVP-gating** appendix. Each pillar carries a live/partial status, a **Pending** checklist, and a compressed **Closed** ledger. **This is where "what's done" and "what's next" both live.**

## What to do when invoked

1. Read `.design/foundation.md` in full.
2. Read only `.design/graph.md`'s header (Version / Status / Source data lines) — not the full schema yet.
3. Read `.design/architecture.md`'s Orientation + "Layers at a Glance" table.
4. Read `.design/domain.md`'s Bounded Context overview (top section).
5. Do **not** read `.design/track.md`, and do **not** run `git log`/`git status` yet — both are loaded only if "Know the current status" is picked below. Nothing in this skill runs a status check until that option is chosen.
6. Report back **exactly** this and nothing else — no synthesis, no status, no gaps, no recommendation, no restating what the docs said:

   ```
   (docs read: foundation.md, graph.md, architecture.md, domain.md)

   1. Understand foundation/architecture/design
   2. Understand graph model
   3. Add a new feature
   4. Fix a bug
   5. Know the current status
   6. Something else
   ```

   Plain text output, not `AskUserQuestion` — six options exceeds that tool's four-option cap, and the point is to show only this menu, not wrap it in a tool-mediated prompt.

7. Take the reply (a number or the user's own words) and go straight into the matching action — no recap first:
   1. **Understand foundation/architecture/design** — walk through what was already read in steps 1–3 conversationally; go deeper into any section on request.
   2. **Understand graph model** — read `.design/graph.md` in full now (step 2 above only loaded its header); walk through domains, entities, and relationships.
   3. **Add a new feature** — hand off to `clean-code` (and `graph-spine`/`api-route-spine` as the work touches those layers).
   4. **Fix a bug** — same paired skills as #3; ask what's broken before reading anything further.
   5. **Know the current status** — *only now* read `.design/track.md` in full and run `git log --oneline -10` / `git status --short`, then report: the Pillar Map's live/partial status per pillar, each pillar's **Pending**/**Closed** lists (and the **Onboarding** section), and whether the working tree has uncommitted changes. This is the old unconditional status report, now gated behind this choice instead of running every invocation.
   6. **Something else** — ask what, then route from there.

## Response stance for branches 1, 2, 5, 6

The menu in step 6 is a literal contract — print it verbatim, nothing added. Once a branch is picked, that contract no longer applies; default back to plain, concise answers: 2-3 sentences for a direct question, expanding into deeper analysis only when the question's own complexity earns it. Never pad with restated doc content the user can already see, headers for a one-paragraph answer, or a summary of what you're about to say before saying it. Always land on a judgment, not just a laid-out menu of options — if the docs and the code disagree, say which one you'd trust and why, don't just note that they differ.

## Known staleness to flag, not silently fix

Default stance: trust the code and recent commits over the docs when they disagree. The docs below are maintained by hand and lag the write path; `git log`/the actual repo state is the ground truth they're supposed to describe.

- **Tracker vs. code.** `track.md` is a pillar/layer-readiness lens maintained by hand and can drift behind what's actually committed — this happened once already (`journey/v1-plan.md` and `journey-first.md` both drifted behind real work and were retired to `__ref/` on 2026-11-15 once `track.md` absorbed what was still true). Cross-check its statuses against `git log` — if the tracker says something is a gap but the code and recent commits show it built, trust the code and flag the tracker as stale.
- **Graph doc vs. code.** `graph.md` gets updated as schema changes land; check its Version header against `cli/semantic-contract/contracts/v2.ts` and the live write paths in `api/modules/*/repo.ts` and `agents/tools/*.ts` — the doc can drift behind the actual write path.
- **Domain doc vs. graph doc.** `domain.md`'s Entities/Repositories map onto `graph.md`'s node types. If a domain-doc concept has no corresponding node in the graph doc (or vice versa), flag the drift rather than assuming one is wrong.

## Paired skills

- `clean-code` — general design/dev conventions once you're past "what's the state" and into "how do I write this"
- `graph-spine` — Cypher coding rules and `lib/graph-db` call shape
- `api-route-spine` — API-route lookup and the add-a-route workflow

Don't duplicate `.design/graph.md` or `.design/domain.md`'s content here — this skill is about project *state*, not schema or domain model.
