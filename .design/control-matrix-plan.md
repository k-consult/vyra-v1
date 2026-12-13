# Obligation Control Matrix — Build Plan

**Status (2026-12-10):** §1–§7 all done for **iteration 1** scope — data, correlation agent, read-only API, display-only UI, all verified live (see each section's ✅ note in Sequencing). Deferred to a later iteration, by explicit scope cut: the upload endpoint/button (original asks #2/#3), correlation-on-upload (vs. the current run-once-after-seeding flow), and "needs-ratification" flagging for ambiguous correlation pairs.

**§4a addendum (same day) — correlation run-state machine.** The agent was initially wired into the continuous scheduler loop; pulled back out once it became clear that was the wrong default (re-reasoning over the same unconfirmed pairs with the local LLM every 60s, indefinitely, for a job that only has new work after an ingest or an upload). Replaced with two explicit triggers and a shared lock so neither can overlap the other:

- **`ingest.sh` runs it once**, as step 3, after a full catalog sync — the one point new candidate pairs can appear today.
- **The Matrix UI's "Correlate Obligations" button** runs it on demand — the API spawns the same agent as a detached child process (same `child_process` pattern `api/modules/tenants/repo.ts`'s `runCatalogSync`/`runClassification` already use for CLI/agent invocation from the API — `architecture.md`'s "agents never called in-process by the API" rule, honored by spawning, not importing) and does **not** await its exit; a correlation pass over ~140 pairs takes minutes, and holding the POST open that long would hang the browser.
- **Mutual exclusion is the agent's own job, not either trigger's.** A new singleton `CorrelationRun` node (`id: 'default'`, same idiom as `TenantBlueprint`) holds `status: 'idle' | 'running'`. `beginCorrelationRun()` acquires it with one atomic `MERGE ... WHERE status <> 'running' ... SET status = 'running'` write — race-safe under a genuine tie between the two triggers, unlike a read-then-write check. The API's own pre-check before spawning (`GET`-then-409) is a fast-fail UX nicety only; correctness never depends on it.
- The Matrix UI's button reflects this state directly: disabled (not hidden) while `status: 'running'`, re-enabled the moment it flips back to `idle` — detected by polling `GET /catalog/correlation-status` every 4s only while a run is in flight, which also refreshes the matrix on completion so newly-confirmed correlations appear without a manual reload.
- `scheduler.ts` now runs `scheduledAgents` (everything except `correlation-intelligence`), not `agents` — `registry.ts`'s on-demand entrypoint still resolves it by name for both triggers above.

**Verified live, all of it:** `ingest.sh`'s new step 3 ran for real against the catalog graph and left `CorrelationRun` in `idle` with real counts. Started a second invocation while the first was still mid-run — it hit the agent's own lock and exited immediately logging "already in progress — skipping"; `POST /catalog/correlate` returned 409 for the same window. Drove the actual UI with Playwright: the button reads `{"text":"Correlate Obligations","disabled":false}` when idle (with live "N pairs not yet tried · last run …" caption) and `{"text":"Correlating…","disabled":true}` within ~1s of a real server-side run starting, confirmed by polling `GET /catalog/correlation-status` directly alongside the browser check — screenshots of both states captured. One real bug caught and fixed in the process: the first `handleCorrelate` implementation fired a `GET` for fresh status immediately after the `POST` resolved, but `POST /catalog/correlate` only spawns the child process and returns — it doesn't wait for that process's own `ts-node` cold start + Neo4j driver init to actually acquire the lock, so the immediate follow-up `GET` could still read `idle` and the button would flicker enabled. Fixed with an optimistic client-side `status: 'running'` set the moment the `POST` itself succeeds; the 4s poll then takes over with real server state and self-corrects if the spawn ever fails.

**§4b addendum (2026-12-13) — staleness recovery + wait-not-skip for `ingest.sh`.** A real `./ingest.sh` run hit "already in progress — skipping" with no way to tell what was holding the lock or when it'd clear, surfacing two real gaps in §4a's design, not just a rough edge:

- **No staleness recovery.** If a run ever died before reaching its `finally` (killed process, crash), `CorrelationRun` would stay `'running'` forever with no way out — nothing in the original design distinguished "legitimately busy" from "wedged." `beginCorrelationRun()`'s acquire condition is now `status <> 'running' OR startedAt older than 30 minutes` (`STALE_AFTER`, `agents/tools/graph-write.ts`) — real runs finish in minutes at current data volumes, so 30 minutes "still running" is treated as abandoned, not slow. It also now returns the pre-existing `startedAt` even on a failed acquire, so a skip/wait log line can say *when* the holder started, not just that one exists.
- **Skip was the wrong default for `ingest.sh` specifically.** The Matrix button skip-on-conflict is fine (a human can just click again), but `ingest.sh` silently skipping its one correlation pass could leave that sync's freshly-ingested rows uncorrelated indefinitely if something else happened to hold the lock at that exact moment. `correlation-intelligence`'s `run(arg)` now takes an optional `'--wait'` mode: polls every 15s (logging "already in progress (started …) — waiting..." each time) instead of skipping, bounded at 35 minutes so a genuinely wedged lock can't hang the script forever (staleness recovery fires within that window regardless). `ingest.sh` passes `--wait`; the API's spawn for the button does not.
- Added explicit "acquired correlation lock — run starting" and "run complete — N candidate pair(s), M confirmed" log lines, and `ingest.sh` now prints its own timestamped start/complete lines around step 3 — the actual ask being "there should be a running … completed entry so we know the process is completed."

**Verified live:** skip-without-wait now logs the holder's real start time; a lock artificially aged to 60 minutes was successfully reclaimed despite `status: 'running'` (staleness recovery); `--wait` mode polled and logged "waiting..." three times against a held-but-fresh lock, then acquired and started on the very next poll after the lock was cleared.

**§0a correction (2026-12-13) — Boiler's CPCB column was missing a row.** A user report ("only one entry shows for CPCB × Boiler") turned out not to be a display or propagation bug — a full re-read of the actual PDF pages (images, not a copy-pasted text excerpt, which is exactly the kind of thing that garbles multi-column table attribution) confirmed Boiler's CPCB cell genuinely has **two** obligations: stack emissions (already live as `AA-02`) and "Boiler stack height norm [Annual] / Measure stack height," which the original §1 transcription simply dropped. Every other cell across both PDF pages was re-checked line by line against what's live and matched exactly. Added as `AA-06`/`CTRL-AA-06` (mirroring `AA-04`'s DG-Set-stack-height shape, same `CLA-AIR_ACT_1981` clause), synced into the central catalog, and verified live in the actual browser — the Boiler row now shows both obligations. The raw transcription file (`.design/__ref/synthetic-data/obligation-control-matrix/cpcb.csv`) was corrected to match, so the source record and the live data agree. Aside, not acted on: the PDF's own "Totals & Reuse" summary line (e.g. "DG 11 obligations") doesn't reconcile against its own detailed table for several assets in both directions — read as an imprecise hand-written total in the source document, not a signal of further missing rows (the per-cell re-read is the reliable check, and it found nothing else).

**What this builds.** A global Catalog screen rendering the Asset-Type × Framework → Obligation → Control matrix (the shape in `VYRA_Master_Document_v3.pdf` pp.7–9: 10 asset types × {CPCB, ISO, ESG, AMC/Insurance}, each cell listing the obligations that apply and the control(s) that satisfy them, with cadence), plus an upload path that lands new obligation/control rows and has the system draft cross-framework correlations (same control reused across obligations) rather than silently duplicating controls per framework.

This is Catalog-pillar work (`foundation.md` §1, Knowledge domain) — `Obligation`/`Control` are `:Catalog` nodes, global and tenant-independent. The screen belongs next to the existing global `/catalog` view's Classifications tab, not under `/tenant/catalog`.

It directly extends two things already designed but not built, both in `vyra-schema.md`:
- The **Proposed Extension** section (cross-source obligation correlation, structured cadence, many-valued `IMPLEMENTS`) — this plan implements steps 1 and a cut-down version of 3/6 from that section's sequencing table, deferring the ingestion-time many-valued-edge mechanism (step 2) to a later pass.
- `applicability-intelligence`'s job list (`applicability.md` §4) — this plan adds the "draft candidate correlations" job already named there as a future extension.

---

## 0. Decisions this plan is making (flagged, not silently picked)

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | **AMC/Insurance is a 4th catalog-tier framework column**, seeded as generic `:Catalog` `Obligation`/`Control` rows tagged `['AMC']`/`['Insurance']` — not tenant-specific `Obligation:Enterprise` rows derived from a real `Contract`/`Warranty`. | **Adopt.** The PDF itself treats AMC/Insurance as a reference column with the same shape as CPCB/ISO/ESG (e.g. "Quarterly AMC service"), not one tenant's actual contract terms. | Keeps the matrix screen uniform across all 4 columns. A real tenant's `Contract`/`Warranty`-derived obligation (the Proposed Extension's original `obligation-correlation-proposal` tenant-tier Decision) can later correlate *against* this generic reference row — the two mechanisms aren't in conflict, they're central-tier default vs. tenant-tier override, same pattern `SubjectType` already uses. |
| D2 | **ESG obligations need a parent `Standard` node** (`Clause.standardId`/`regulationId` is XOR, never both — no ESG `Standard` exists today). | Seed one minimal `Standard` row, e.g. `STD-ESG-GENERIC` ("ESG Disclosure Framework — generic"), explicitly tagged as a placeholder in its `tags`/description, not a real named standard (BRSR/GRI) until one is actually sourced. | Satisfies the XOR invariant without fabricating a citation to a real standard we haven't verified. Flagged in the seed data's own description so nobody later treats it as authoritative. |
| D3 | **Correlation is written as a direct Cypher edge, not through the CSV ingestion compiler.** `Control -[:IMPLEMENTS]-> Obligation` stays 1:1 at ingestion time (today's compiler is embedded-FK, singular, and that doesn't change); the correlation agent adds a *second* `IMPLEMENTS` edge from an existing `Control` to another framework's `Obligation` once it's confirmed as a real reuse. | **Adopt for MVP**, defer the Proposed Extension's step 2 (ingestion-time many-valued edge via the `edges/` subfolder mechanism) to a later pass. | Neo4j already allows a node to have two outgoing `IMPLEMENTS` edges — nothing stops a live agent write from adding one, same precedent as `SubjectType`'s admin-write-plus-CSV-backfill (`subject-type-seed.ts`). This ships real reuse in the graph (and the matrix's "defined once, reused" claim) without a compiler rewrite as a prerequisite. |
| D4 | **Missing asset-type vocabulary** — the PDF's 10 asset types only have 3 live `SubjectType` rows today (`ST-BOILER`, `ST-DG_SET`, `ST-STP`). ETP, Compressor, Chiller, Fire System, Transformer, Lifts/Elevator don't exist; `ST-HAZARDOUS_WASTE_YARD` exists but was deliberately reclassified `Asset → General` on 2026-11-22 for having zero real `Obligation.BINDS_TO_TYPE` backing it. | Add the 6 missing rows via the existing live admin add path (`POST /catalog/subject-types`, `central: true`). Re-open the `ST-HAZARDOUS_WASTE_YARD` reclassification question once this plan's CPCB CSV gives it real `Obligation` backing — reclassifying `General → Asset` is already a supported edit path (`isValidSubjectTypeUpdate`'s usage-zero gate won't block it, since the row currently has zero `Asset` usage). | Governing rule from `graph.md`/track.md stands: a `SubjectType` row is only legitimate if a real `Obligation.BINDS_TO_TYPE` points at it. This plan is exactly the event that makes Hazardous Waste Yard's asset-type legitimate again. |
| D5 | **CPCB rows in the matrix may overlap with CPCB obligations already seeded** (`cli/feeds/csv/catalog/cpcb/`). | Reconcile by `SubjectType` + near-duplicate obligation text before writing new CPCB rows — don't blind-append. ISO/ESG/AMC have no prior seed, so no reconciliation needed there. | CPCB is the one framework with a live board already (`AUTH-009`/`AUTH-010`); duplicating it would double-count coverage scoring. |

If any of D1–D4 should go the other way, say so before Phase 2 starts — D5 just needs doing carefully, not a decision.

### 0a. Findings from doing D5/D2 for real (revises both)

Actually reconciling the PDF against the live CPCB board (`cli/feeds/csv/catalog/cpcb/obligations.csv`/`controls.csv`/`tasks.csv`/`schedules.csv`) turned up more than expected — recorded here instead of silently baked into the CSVs:

- **CPCB coverage is mostly already live, with real statute citations** — the PDF's generic cell text is an illustrative stand-in, not new content to transcribe verbatim. Reuse existing rows (and their *real* cadence from `Schedule`, not the PDF's illustrative bracket) rather than creating parallel duplicates:

  | Asset / PDF CPCB cell | Reuse | Real cadence (from `Schedule`, not PDF text) |
  |---|---|---|
  | Boiler — stack emissions | `AA-02` / `CTRL-AA-02` | month/6 (Half-yearly) — PDF said Monthly; the live Task is the authoritative one, not the illustration |
  | DG Set — stack emissions, stack height, used-oil manifest | `AA-01`/`AA-04`/`HW-02` + their Controls | month/6, month/12, none (ad hoc "~2x/year" — `cadenceRaw` only, no `cadenceUnit`/`Interval`, same "can have either, both, or neither structured" precedent `Report` already sets) |
  | STP — effluent quality | `WA-01` / `CTRL-WA-01` | month/1 (Monthly) |
  | Hazardous Waste Yard — storage duration, segregation | `HW-01`, `HW-03` + Controls | week/1 both |

  **Genuinely new CPCB-side gaps** (nothing existing covers these): STP sludge disposal, both ETP obligations (no `ST-ETP`/effluent-treatment-plant data exists at all — distinct from `ST-STP`), a general hazardous-waste-to-authorized-disposer manifest obligation (`HW-02` is scoped specifically to DG-set used oil, not general yard disposal), and Fire System's NOC. Compressor/Chiller/Transformer/Lifts genuinely have **no** CPCB obligation — the PDF marks these `—` itself, so this is documented absence, not a gap to fill.

- **D2 revised for ISO specifically.** A real `Standard` seed already exists — `cli/feeds/csv/catalog/ignore/standards.csv` (10 rows: `STD-001` ISO 45001:2018 through `STD-010` IS 3844/NBC), sitting unsynced in `ignore/` per `track.md`'s note that this folder is deliberately excluded from `catalog-sync.ts`. Every PDF ISO-column obligation is environmental-aspect language (ISO 14001 §6.1.2's own term) — so ISO obligations bind to the **real** `STD-002` (ISO 14001:2015), migrated into a new `iso/` board folder, not a fabricated placeholder. ESG still has no real standard anywhere in the repo, so D2's placeholder approach stands for ESG only: `STD-ESG-REF` ("Vyra Reference — ESG Disclosure, generic"), and AMC/Insurance similarly gets `STD-AMC-REF` ("Vyra Reference — Vendor/Insurer Cadence, non-regulatory") since it has no statutory backing by design (D1). Naming them `*-REF` rather than `*-GENERIC` to read clearly as "not a certification body" in any future UI/export that lists `Standard.body`.

- **Fire System's CPCB-column content gets its real authority, not literally the `cpcb` board.** `cli/feeds/csv/catalog/fire/` already exists with a real `REG-002` ("State Fire Prevention and Life Safety Act / Fire NOC Rules", `AUTH-002`) but zero `Clause`/`Obligation`/`Control`/`ComplianceArea` files yet. Fire NOC is governed by that Act, not any CPCB statute — so the new Fire System obligation is authored under the `fire` board (first real content it's ever had), reusing `REG-002`, not CPCB's regulations.

- **D6 (new) — "framework" is a tag, independent of the authority-board tag already in use.** The PDF's "CPCB" column is really shorthand for "Indian statutory requirement," which in this repo is already split across 8 real authority boards (`bis`/`cpcb`/`ea`/`factories`/`fire`/`fra`/`hse`/`peso`) — conflating "CPCB the column" with "`cpcb` the board" would misattribute Fire System's obligation to the wrong authority. Add a new tag value, `Framework:CPCB` / `Framework:ISO` / `Framework:ESG` / `Framework:AMC` / `Framework:Insurance`, written alongside (never replacing) each row's real board/origin tag (e.g. Fire System's new obligation carries both `Fire` and `Framework:CPCB`). The matrix API (§5) groups by this tag, not by `authorityId` — matches `graph.md`'s own established mechanism ("the authority/board name is one of these tag values, not a separate structural label"), just one more tag dimension on the same field, not a schema change.

- **`catalog-sync.ts` needs zero code changes for new boards** (revises §3 below) — `discoverBoards()` already does a filesystem scan of every folder under `cli/feeds/csv/catalog/` except `ignore/`, and `FILENAME_TO_ENTITY_TYPE` maps filenames to node types by convention. A new `iso/`/`esg/`/`amc-insurance/` folder with the right filenames is picked up automatically — this is already the Registry/auto-discovery pattern (clean-code §3.2), not something to extend.

---

## 1. Source data — PDF → one CSV per framework

**Input:** `VYRA_Master_Document_v3.pdf` pp.8–9 ("10 Assets × 4 Obligation Categories: Full Obligation → Control Matrix").

**Output:** four CSVs, columns `ASSET_TYPE, OBLIGATION, CONTROL, CADENCE` — one row per (asset type, obligation) pair, `CONTROL` and `CADENCE` (`Annual`/`Monthly`/`Quarterly`/etc., taken from the `[bracket]` in the PDF text) inline:

- `cli/feeds/csv/catalog/cpcb/obligation-control-matrix.csv` (new file alongside the existing CPCB board)
- `cli/feeds/csv/catalog/iso/obligation-control-matrix.csv` (new board)
- `cli/feeds/csv/catalog/esg/obligation-control-matrix.csv` (new board)
- `cli/feeds/csv/catalog/amc-insurance/obligation-control-matrix.csv` (new board)

This is a one-time manual transcription of two dense PDF pages (~60 obligation rows total per the PDF's own count), not a generic PDF-table-extraction tool — not worth building a parser for a one-off 2-page table. Transcribe directly from the already-extracted page text, cross-checked against the PDF's own totals (Boiler 9→7, DG Set 11→7, STP 7→5, ETP 6→5, Compressor 4→4, Chiller 5→4, Fire System 6→5, Transformer 3→2, Hazardous Waste Yard 6→4, Lifts 3→3 — 60 obligations / 46 unique controls) as the completeness check.

Each row also needs an `ASSET_TYPE` value that resolves to a `SubjectType.id` (existing or newly added per D4) — the CSV's `ASSET_TYPE` column is human-readable (e.g. `"Boiler"`), resolved to `ST-BOILER` at ingestion time the same way other boards resolve human labels to catalog ids today.

---

## 2. Schema additions (additive only — run through `/graph-spine` before implementation)

1. **`Obligation.frequencyUnit` / `frequencyInterval` / `cadenceRaw`** — new properties, same split-cadence shape `Report.cadenceUnit/cadenceInterval/cadenceRaw` already established. This is step 1 of `vyra-schema.md`'s Proposed Extension sequencing, done now because the CSV's `CADENCE` column needs somewhere typed to land. `limitValue/limitUnit/limitComparator` (the Extension's other new properties) are **not** part of this plan — nothing in the matrix needs a numeric threshold yet.
2. **`v2.ts` contract**: add `frequencyUnit`/`frequencyInterval`/`cadenceRaw` to `Obligation.props`. No new node types, no new relationship types — `BINDS_TO_TYPE`/`IMPLEMENTS` already exist and already do what's needed.
3. **New `Standard` row** for D2 (`STD-ESG-GENERIC`).
4. **6 new `SubjectType` rows** for D4, added through the already-live admin path, not a raw CSV edit (so the existing tenant-replication + CSV-backfill fan-out in `subject-type-seed.ts` runs and every tenant's local `SubjectType` copy picks them up too).

No changes to `Control`, `Clause`, or any relationship type. No compiler change (D3 defers that).

---

## 3. Ingestion

- **No `catalog-sync.ts` code change** — `discoverBoards()` already scans every folder under `cli/feeds/csv/catalog/` except `ignore/` and maps filenames to node types by convention (§0a). A new `iso/`/`esg/`/`amc-insurance/` folder with the right filenames is synced automatically the next time `--authority` is omitted (or named explicitly for a targeted run).
- CPCB's genuinely-new rows (§0a) append directly to the existing `cpcb/obligations.csv`/`controls.csv` — no new file, no duplication of what's already live.
- Fire System's obligation lands in `fire/`'s first-ever `clauses.csv`/`obligations.csv`/`controls.csv`/`complianceAreas.csv`, reusing the board's existing `REG-002`/`AUTH-002`.
- ISO is a **new board** (`iso/`): `standards.csv` carries the real `STD-002` (ISO 14001:2015) migrated out of `ignore/`, plus a new `clauses.csv`/`obligations.csv`/`controls.csv`/`complianceAreas.csv`.
- ESG and AMC/Insurance are **new boards** with no real regulatory authority behind them by design (D1/D2) — each gets a minimal `standards.csv` (`STD-ESG-REF`/`STD-AMC-REF`) plus `clauses.csv`/`obligations.csv`/`controls.csv`/`complianceAreas.csv`, skipping `authorities.csv`/`jurisdictions.csv`/`regulations.csv` entirely since there's no real Regulation to seed (`Clause.standardId` is populated, `regulationId` stays blank — already how the XOR is expressed elsewhere in the schema).

---

## 4. Correlation (the "auto-classify/correlate" ask)

Extends `applicability-intelligence` (`agents/agents/applicability-intelligence/index.ts`) with the job already named as a future extension in `applicability.md` §4 / `vyra-schema.md`'s Proposed Extension §6 — **central tier, admin-confirmed, no Decision gate**, same precedent as `SubjectType`'s admin registry (one actor, nothing to check against, unlike a tenant-side proposal).

**Trigger:** after any new Obligation/Control rows land (initial CPCB/ISO/ESG/AMC seed in Phase 1, or a later upload in §6) — the agent:
1. Groups candidate `Obligation` rows by shared `SubjectType` (`BINDS_TO_TYPE`).
2. Within a group, compares `Control` text + `complianceAreaId` across frameworks for a real match (e.g. CPCB's "Emission test + log" and ISO's "same emission test" against the same Boiler).
3. On a confident match, writes a second `IMPLEMENTS` edge from the *existing* `Control` to the *other* framework's `Obligation` (`MERGE`, same idempotent-receiver discipline every other write path uses) — it does **not** create a duplicate `Control` node.
4. On an ambiguous or contradicting match (different cadence/limit with no clear stricter side — the Extension's §4 conflict-resolution logic, reused as-is), it flags `needs-ratification` rather than guessing — surfaced in the matrix UI as a visible flag, not silently merged or silently skipped.

This is where the matrix's "defined once, reused" property actually comes from — without it, every framework's CSV just produces its own private `Control` per row and the screen would show 60 obligations and 60 controls, not 60 obligations and ~46.

---

## 5. API

New routes in `api/modules/catalog/` (`repo.ts`/`index.ts`, following the existing route→repo two-layer pattern — see `/api-route-spine`):

| Route | Purpose |
|---|---|
| `GET /catalog/obligation-control-matrix` | Returns the full Asset-Type × Framework grid: for each `SubjectType` (`bindsAt: Asset`), for each framework tag, the `Obligation`s bound to it and the `Control`(s) implementing each, with cadence. One query, grouped server-side — the UI should not reassemble this from several calls. |
| `POST /catalog/obligation-control-matrix/upload` | Accepts a CSV in the `ASSET_TYPE, OBLIGATION, CONTROL, CADENCE` shape plus a `framework` field. Validates rows against the semantic contract's shape (reusing `isValid`-style guards per `/clean-code`), writes `Obligation`/`Control` directly via `lib/graph-db` (same live-write precedent as `subject-type-seed.ts` — **not** a shell-out to the CLI pipeline, since UI→API must never reach the CLI), appends the same rows to the board's CSV file for reproducibility on a fresh tenant provision, then runs the §4 correlation pass on just the newly-written rows. |

`central: true` request option on both, same as every other global-Catalog-only route (`subjectTypes`, `addSubjectType`, etc.) — this is reference data, not a tenant view.

---

## 6. UI

- New `View` value `'obligation-control-matrix'` added to `catalog.tsx`'s existing `View` union (`'regulations' | 'obligations' | 'classifications' | 'graph' | 'calendar'`), as a tab alongside **Classifications** — global-Catalog-only (excluded from `tenantScoped` tab list, same as Classifications is today).
- Grid: rows = asset type (`SubjectType`, `bindsAt: Asset`), columns = framework (CPCB / ISO / ESG / AMC·Insurance). Each cell lists its obligations, each with its control(s) and cadence — same information density as the PDF matrix, not a simplified summary. A control reused across two framework cells in the same row should visibly indicate that (e.g. a shared badge/footnote), since that's the whole point of D3's correlation write.
- **Upload button** on this screen → file picker (CSV) + a framework selector, posting to `POST /catalog/obligation-control-matrix/upload`. On response, show: rows ingested, controls reused vs. newly created (from §4's correlation result), and any `needs-ratification` flags — don't silently swallow the agent's output.
- Follow the project's established palette/layout conventions (per CLAUDE.md's Design & Diagrams section) — this is a dense reference table, not a chart; no `dataviz` skill chart treatment needed, but double-check CSS custom properties are declared inside `:root { ... }` if any new stylesheet is touched.

---

## 7. Verification

Per CLAUDE.md's Verification requirement — before calling this done:
- Run `./ingest.sh` (or the narrower `catalog-sync.ts` boards) against a real Neo4j database and confirm all four boards load without error, including the reconciled CPCB rows.
- Query the live graph to confirm: every `SubjectType` in the matrix has at least one real `Obligation.BINDS_TO_TYPE` reference (closing D4's Hazardous Waste Yard gap specifically); the correlation agent produced the expected reuse count (~46 unique `Control`s from 60 `Obligation`s, matching the PDF's own totals, within a reasonable margin).
- Start `./run.sh`, load `/catalog`, confirm the new tab renders the full matrix against live data (not fixture/mock data), upload a small test CSV through the UI, and confirm it appears in the grid without a page reload lie (no `[object Object]`, no stale cache).

---

## Sequencing

1. ✅ Lock D1–D4 (or redirect them) — adopted as recommended; D5/D2 reconciliation then surfaced the §0a findings and D6.
2. ✅ §1 — transcribe the 4 CSVs (`.design/__ref/synthetic-data/obligation-control-matrix/`), do the D5 CPCB reconciliation.
3. ✅ §2 — schema additions: `Obligation.frequencyUnit/frequencyInterval/cadenceRaw` in `v2.ts`; `STD-002` (real ISO 14001) migrated from `ignore/`, `STD-ESG-REF`/`STD-AMC-REF` placeholders; 6 new `SubjectType` rows + `ST-HAZARDOUS_WASTE_YARD` reclassified `General → Asset`, seeded directly into `cpcb/subjectTypes.csv` (not the live admin-API path, since this was a fresh/no-tenant-yet seed, not a post-launch registry edit).
4. ✅ §3 — ingestion: new `iso`/`esg`/`amc-insurance` board folders + `fire`'s first-ever Obligation/Control data + `cpcb`'s 4 new rows. No `catalog-sync.ts` code change needed (already auto-discovers boards). Dry-run validated, then loaded for real into the live `agentic-grc` catalog graph and verified (SubjectType backing, `Framework:*` tag counts, cadence fields, zero pre-existing multi-`IMPLEMENTS` controls) — see commit for the query output.
5. ✅ §4 (iteration 1 scope) — new `correlation-intelligence` agent family (`agents/agents/correlation-intelligence/`), registered in `registry.ts`, runnable via `npm run dev correlation-intelligence` or the scheduler. `agents/tools/graph-read.ts`'s `fetchCorrelationCandidates()` finds cross-framework Obligation pairs sharing a `SubjectType` whose Controls aren't yet linked; `graph-write.ts`'s `writeCorrelationEdge()` writes the second `IMPLEMENTS` edge directly (no Decision node, per D3), carrying `origin/confidence/rationale/agentId` as edge provenance. **First live run exposed a real gap**: an initial 0.75 threshold with a softer prompt let the local `llama3.1:8b` model confirm several same-topic-but-different-evidence false positives (e.g. a sludge-disposal manifest matched against an unrelated environmental-aspect register just for sharing "STP"). Tightened the prompt to demand naming the *specific evidence source* each control collects and raised the threshold to 0.85 — re-run against the same 141 candidate pairs dropped to 4 confirmed, all genuine reuse (DG Set used-oil manifest CPCB↔ISO, Chiller leak log ISO↔ESG ×2, Transformer oil test ISO↔AMC). Known limitation, named rather than hidden: a small local model's confidence score is the *only* gate here (D3's no-Decision-gate choice) — reasonable at this data volume and threshold, but worth a human-review step if correlation volume grows past what spot-checking can catch. "Needs-ratification" flagging for ambiguous pairs (§4's original design) is deferred past iteration 1 — a rejected pair today just produces no edge, logged, not surfaced anywhere yet.
6. ✅ §5 (iteration 1 scope, read-only) — `GET /catalog/obligation-control-matrix` (`api/modules/catalog/`), grouped server-side (SubjectType → Framework tag → Obligation → Controls, with `reused` flagging a correlation-intelligence-written edge). No upload/POST route yet — deferred past iteration 1 along with the correlation-on-upload trigger in §5's original design.
7. ✅ §6 (iteration 1 scope, display-only) — new "Matrix" tab in the global `/catalog` screen (`ui/src/features/catalog/catalog.tsx`), fixed CPCB/ISO/ESG/AMC-Insurance columns, lazy-loaded on tab open. A control badged with a reuse icon is one correlation-intelligence wrote. No upload button yet.
8. ✅ §7 — verified live: typechecked `api`/`ui`, started both against the real `agentic-grc` graph, drove the actual page with Playwright (no project `run` skill existed for this repo, so one should probably get captured later). Screenshot confirmed real data renders, including the Chiller row's two correlation-intelligence-written controls badged correctly under ESG, and horizontal scroll reaches the AMC/Insurance column.

One remaining manual follow-up from step 3: `ST-HAZARDOUS_WASTE_YARD`'s `Asset→General` fix was only applied to the central catalog seed — any tenant database already provisioned before this change (e.g. `orchid`) still holds the stale `General` copy and needs the live reclassify-via-admin-update path run against it separately.

## Out of scope (this pass)

- Ingestion-time many-valued `IMPLEMENTS` via the `edges/` subfolder mechanism (Proposed Extension step 2) — D3 defers this.
- Tenant-tier `obligation-correlation-proposal` (a tenant's real `Contract`/`Warranty` correlating against this catalog's generic AMC row) — separate Decision-gated flow, not needed to ship the matrix screen itself.
- `Obligation.limitValue/limitUnit/limitComparator` and the Extension's numeric conflict resolution — no sourced thresholds exist yet (same open item `applicability.md` already flags for `ApplicabilityRule`).
- A generic PDF-table-ingestion tool — this plan transcribes the one PDF by hand; building a parser for a single 2-page table isn't justified.
