# Document-Sourced Catalog Ingestion — Design & Approach

## Context

Every regulatory board under `cli/feeds/csv/catalog/<authority>/` is hand-authored today: a person reads the source PDF and types `regulations.csv`/`clauses.csv`/`obligations.csv`/`controls.csv` in the exact shape `cli/semantic-contract/contracts/v2.ts` defines. `catalog-sync.ts` then discovers those files by filename convention and runs them through the existing, channel-agnostic `Parser → Compiler → Projection → LOAD CSV` pipeline.

`foundation.md` §1 already specifies that this hand-authoring step is one channel among several, not the only legitimate one: *"Every input channel resolves to the same target shape … the channel is recorded as provenance, never a parallel schema"* and *"Unstructured text is interpreted, not merely parsed … a low-confidence extraction lands in an explicit `pending-interpretation` state."* Nothing in the codebase builds that channel yet — `sourceDocumentId`/`sourceAnchor` exist on `Clause`/`Obligation` today, but they're synthesized from a column a human typed (`graph.md:622`), not extracted from a retained source document.

This plan is that missing channel: read a raw regulation document (PDF/DOCX/HTML), use a local model to baseline it into the same CSV shape the hand-authored boards already use, and let everything downstream of `compile()` run completely unchanged.

**Decisions locked for this pass:** local Ollama (no new model/cloud dependency — same instrument every other agent family uses), and literal CSV files written to disk (inspectable/diffable/versionable the same way the hand-authored boards already are, rather than rows passed in-memory straight into `compile()`).

## What stays unchanged

Nothing downstream of a finished, on-disk `regulations.csv`/`clauses.csv`/`obligations.csv`/`controls.csv` changes. `catalog-sync.ts`'s filename-convention discovery, `compile(v2, entityType, rows, fileName)`, `buildIR`, `project`, and the `LOAD CSV` runtime are all channel-agnostic already — proven by `document-catalog-sync.ts`, which feeds a customer spreadsheet into the same `compile()` call today. A model-generated board is, from the moment its CSVs land in an authority folder, indistinguishable from one a person typed.

## Why this doesn't live in `cli/`

`cli/`'s stated job is deterministic: CSV in, graph out, no reasoning, no model calls (`CLAUDE.md`, `architecture.md`). Extracting structure from a raw document is the opposite — a reasoning task with a confidence, which is exactly what `agents/` already exists to do, via `agents/runtime/index.ts`'s `runAgentLoop`/`reasonWithLLM` and the local Ollama model. The difference from every existing agent family is only the I/O: today's agents read/write the graph via `agents/tools/graph-read.ts`/`graph-write.ts`; this one reads a file and writes a CSV file. That's two new tool modules, not a new workspace or a new runtime.

`foundation.md`'s operating model table already names the persona and agent family for this exact job — **L1 Knowledge: Catalog Admin → Regulatory Intelligence Agents** — so the new family is `agents/agents/regulatory-intelligence/`, filling in a row the spec already reserved rather than inventing a new one.

Per `architecture.md`'s rule that the API never calls agent code in-process, this agent is triggered the same arm's-length way `applicability-intelligence` is today: `tenants/repo.ts`'s `runClassification` spawns it via `runScript(...)` as a child process, reads back a summary sidecar. A new upload endpoint for regulatory documents follows that same shape, not a new mechanism.

## The pipeline

**Stage 0 — Intake.** A raw document (PDF/DOCX/HTML) is uploaded for a specific authority/board, the same multipart-upload shape `tenants/repo.ts`'s `ingestDocumentCatalog`/`ingestStructure` already use: write the file to disk under a predictable path (e.g. `cli/feeds/csv/catalog/<authority>/_source/<timestamp>-<filename>`), keep the original bytes — this retained file is what makes `sourceAnchor` point at something real instead of a synthesized string.

**Stage 1 — Deterministic text extraction. No model.** A plain library step converts the retained file to text, preserving section/clause boundaries where the format has them (PDF page/heading structure, DOCX headings, HTML tags). Candidate libraries (none of this exists in `cli/`/`agents/` today — `cli/package.json` only has `csv-parse`/`csv-stringify`): `pdf-parse` for PDF, `mammoth` for DOCX, `cheerio`/`html-to-text` for HTML. This is accidental complexity, not reasoning — keep the model out of it entirely, same philosophy as `activity-resolution-intelligence`'s deterministic backstops (`cleanActivityName`) staying separate from the LLM call.

**Stage 2 — Chunking. Still no model.** The extracted text is split into clause-or-section-sized candidates (by heading/numbering pattern where detectable, by paragraph otherwise). This becomes the agent's `observe()` — a list of candidates, exactly the same shape every existing agent's `observe` step already returns (`fetchActivityDecompositionCandidates`, `fetchCorrelationCandidates`).

**Stage 3 — Interpretation. The model's only job.** For each chunk, `reasonWithLLM` is asked to propose `Regulation`/`Clause`/`Obligation`/`Control` candidates matching `v2.ts`'s column shape, carrying a `rationale` and `confidence` the same way every other agent's reasoning call already does. This mirrors `activity-resolution-intelligence`'s `reason` step almost exactly — one Ollama call per candidate, strict-JSON response, no multi-turn tool use needed (the "decide what to look at next" requirement in `foundation.md` is satisfied by chunking being candidate-granular, not by a single document-wide reasoning call).

**Stage 4 — Confidence gate.** This is where the hand-off from `foundation.md`'s `pending-interpretation` requirement actually gets enforced, and it's a cheap file-split rather than a new Decision-node type or a new UI:

- **At or above the confidence threshold** → written to the real board files (`cli/feeds/csv/catalog/<authority>/{regulations,clauses,obligations,controls}.csv`), appended or merged by `id`.
- **Below the threshold** → written instead to a parallel, clearly-separated draft (e.g. `.../<authority>/_review/{...}.pending.csv`), never touched by `catalog-sync.ts`'s discovery. A human reviews and promotes (or discards) those rows by hand before they can ever reach the real board files.

Writing to the real board CSVs does **not** make the content live — `catalog-sync.ts` only runs when a human deliberately invokes it (`ingest.sh`, or `--authority=<board>`). That deliberate run is already the review gate every hand-authored board goes through today; this plan reuses it rather than building a second one. A dedicated review *screen* (propose/ratify UI, same pattern as `Blueprint`/`Applicability` proposals) is named explicitly as deferred below, not required for this to work.

**Stage 5 — Unchanged pipeline.** `catalog-sync.ts` discovers the authority folder's files exactly as it does today. Nothing here changes.

## Provenance and versioning

- Every model-produced row carries which channel produced it — a `tags` entry (e.g. `Channel:ModelExtracted`), the same mechanism `tags` already carries `Framework:<X>` on `Obligation` — never a parallel schema, per `foundation.md`'s explicit requirement.
- `sourceDocumentId` points at the Stage 0 retained file (its path/id), `sourceAnchor` at the real chunk/section the model read — both now genuinely addressable, closing the gap noted in `graph.md:622`.
- Re-ingesting a revised document never overwrites a previously-synced `Regulation`/`Clause`/`Obligation` in place — a new `catalogVersion` is produced and the old one superseded via the already-live `supersededBy` mechanism (`REG-001` → `REG-001-V2`), same append-and-supersede discipline as everything else in the Catalog.

## New components (concrete)

- `agents/agents/regulatory-intelligence/` — the new agent family (`observe`/`reason`/`act`/`verify`, following `activity-resolution-intelligence`'s shape).
- `agents/tools/document-read.ts` — Stage 0/1/2: load a retained file, extract text, chunk it. New dependency on a PDF/DOCX/HTML text-extraction library (to pick during implementation).
- `agents/tools/csv-write.ts` — Stage 4: write/append real vs. `_review` CSV rows in `v2.ts`'s column shape. New dependency on `csv-stringify` for `agents/` (already a `cli/` dependency; `agents/` needs its own copy — the two workspaces don't share code except via `lib/`).
- A new upload route (likely `api/modules/catalog/`) accepting a multipart document upload, writing it under the authority's `_source/` folder, and spawning `regulatory-intelligence` via `runScript(...)`, mirroring `tenants/repo.ts`'s `ingestDocumentCatalog`.
- No change to `cli/orchestration/catalog-sync.ts`, the compiler, the projection, or the runtime.

## Deferred / not in this pass

- A propose/ratify **UI screen** for reviewing `_review/*.pending.csv` rows — the file-split gate above is sufficient for this phase; a screen is a natural follow-up once there's real volume to review, same sequencing judgment `subtype-registry-plan.md` made for its own propose/ratify flow.
- Choosing the specific text-extraction libraries and the confidence threshold value — implementation-time decisions, not design decisions.
- Feeding reviewer corrections back into future extraction quality (`foundation.md`'s "Learning closes the loop") — meaningful once there's a review surface to correct *from*.
- Whether local Ollama's extraction quality on real regulatory PDFs is good enough in practice is an open empirical question this plan doesn't resolve — worth a small spike against one real document before committing further build.

## References

- `.design/foundation.md` §1 (Catalog requirements — channel/shape, interpretation vs. parsing, `pending-interpretation`, source-span retention, versioning)
- `.design/graph.md:622` (today's synthesized `sourceDocumentId`/`sourceAnchor`)
- `.design/architecture.md` (cli/ vs. agents/ job boundaries; API-never-calls-agents-in-process rule)
- `cli/semantic-contract/contracts/v2.ts` (the target CSV column shape every channel must resolve to)
- `cli/orchestration/catalog-sync.ts`, `cli/orchestration/document-catalog-sync.ts` (the channel-agnostic loader, and the precedent for a non-board CSV channel)
- `agents/agents/activity-resolution-intelligence/index.ts` (the agent-lifecycle template this plan reuses)
- `api/modules/tenants/repo.ts` (`ingestDocumentCatalog`/`ingestStructure`/`runClassification` — the upload + spawn-as-child-process precedent)
