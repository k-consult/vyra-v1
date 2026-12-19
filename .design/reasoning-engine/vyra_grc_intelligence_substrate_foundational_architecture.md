# Vyra — GRC Intelligence Substrate: Foundational Architecture

**Status:** Proposed foundational architecture  
**Audience:** Product, data, platform, security, GRC, and implementation teams  
**Scope:** The foundational architecture for Vyra's GRC intelligence substrate: governed catalog interpretation, enterprise-context inference, operational data collection, evidence lineage, and reasoning that connects obligations to execution and assurance.

> This document proposes an architecture. It does not claim that these components or controls are already implemented in Vyra. It is foundational for the **intelligence substrate**, not a replacement for the broader Vyra platform foundation: the platform also requires the Catalog, Operational Context, Planning, Oversight, Assurance, Risk, and Onboarding capabilities described in `.design/foundation.md`. The supplied **Vyra Graph Schema v6** is another reference point; all additions below are explicitly proposed.

## 1. Design objectives

Vyra should connect what must be done, what the enterprise is doing, what data it observes, what it infers, and what it can prove—without letting probabilistic model output mutate authoritative graph state directly. The system should:

- Preserve original source text, document structure, version, and location.
- Distinguish source mentions, extracted assertions, canonical concepts, and executable work.
- Resolve references such as “same emission test” against existing activities before creating new ones.
- Keep obligation, control, activity, task execution, schedule, evidence, and evidence reuse distinct.
- Treat collection plans, collection events, observations, datasets, derived values, and evidence packages as distinct but linked entities.
- Record uncertainty, alternatives, provenance, confidence, validation, and approvals.
- Support many-to-many relationships across frameworks, assets, controls, activities, and evidence.
- Make ingestion idempotent and graph changes reviewable, versioned, and reversible.

## 2. Proposed layered architecture

```mermaid
flowchart TB
  L1[1. Source and connector layer] --> L2[2. Parsing and structure layer]
  L2 --> L3[3. Semantic extraction layer]
  L3 --> L4[4. Reference and entity resolution]
  L4 --> L5[5. Ontology, taxonomy and correlation]
  L5 --> L6[6. Validation and governance]
  L6 -->|approved assertions| L7[7. Catalog and enterprise knowledge graph]
  L7 --> L8[8. Planning and execution services]
  L8 --> L9[9. Collection, observation and evidence]
  L9 --> L10[10. Inference, assurance and feedback]
  L10 --> L7
  AG[Agent orchestration and policy] -. proposes/coordinates .-> L2
  AG -. proposes/coordinates .-> L3
  AG -. proposes/coordinates .-> L4
  AG -. proposes/coordinates .-> L5
  AG -. requests .-> L6
  AG -. tool calls .-> L8
```

### Layer responsibilities

| Layer | Responsibilities | Authoritative outputs |
|---|---|---|
| Source and connectors | Register sources, APIs, telemetry streams, documents, enterprise systems, identity, permissions, version, effective dates, content hash, acquisition time | Immutable source record |
| Parsing and structure | OCR, text extraction, table and heading structure, page/row/cell locators, language detection | Stable passages with source coordinates |
| Semantic extraction | Detect candidate obligations, actors, actions, objects, qualifiers, frequency, conditions, exceptions, evidence phrases, and explicit non-applicability | Candidate mentions and source-backed assertions in an intermediate representation (IR) |
| Reference and entity resolution | Resolve aliases, acronyms, “same/above/aforementioned” references, coreference, canonical identity, and duplicate candidates | Ranked candidate links with evidence and uncertainty |
| Ontology, taxonomy and correlation | Type entities, map controlled terms, compare requirements across frameworks, separate identity from similarity and dependency | Proposed classifications and cross-framework mappings |
| Validation and governance | Apply schema/rule checks, conflict checks, impact-based review, approval policy, and graph-write authorization | Accepted/rejected/pending change set and decision record |
| Canonical knowledge graph | Store approved framework knowledge, canonical entities, assertions, provenance, and version lineage | Governed knowledge state |
| Planning and execution | Create programs/workflows/tasks/schedules, deduplicate work, manage assignment and status | Operational execution records |
| Collection, observation and evidence | Define what data is needed, capture collection events and observations, package source records and attestations, preserve evidence lineage | Versioned observation and evidence records |
| Inference, assurance and feedback | Derive metrics/conclusions from observations, evaluate fitness for obligation, build assurance statements, capture outcomes and reviewer feedback | Reproducible inference and assurance records |

## 3. Specialized agents and deterministic services

Agents are bounded reasoning workers. They may interpret context, propose alternatives, explain links, and call approved tools. They are not the system of record and do not perform unrestricted graph writes.

| Agent | Responsibility | Boundary |
|---|---|---|
| Intake coordinator | Select parser and extraction route; coordinate jobs | Cannot assert source authenticity or applicability without evidence |
| Document/table interpretation agent | Interpret layout, row scope, qualifiers, and references | Must cite passage and locator; cannot discard raw structure |
| Obligation extraction agent | Propose atomic requirement statements and qualifiers | Does not decide legal validity or final regulatory interpretation |
| Activity/evidence resolver | Rank canonical activity/evidence candidates; interpret explicit reuse language | Must distinguish SAME_AS from SIMILAR_TO and REUSES_EVIDENCE; abstains on conflicts |
| Ontology/taxonomy agent | Suggest class and taxonomy term mappings | Cannot create or change governed vocabulary without approval |
| Cross-framework correlation agent | Propose equivalence, similarity, coverage, dependency, or shared implementation mappings | Cannot claim that similar requirements are legally equivalent |
| Applicability agent | Propose applicability state and supporting rationale | Cannot turn absence of a row into non-applicability; explicit or approved evidence required |
| Review assistant | Summarize source, alternatives, confidence, and impact to human reviewer | Cannot approve its own proposal |
| Planning agent | Recommend workflow/task plans from approved requirements and activities | Task creation is done through deterministic planning APIs with deduplication keys |

### Deterministic services

Deterministic services own reproducible operations: source registration and hashing, parsing coordinates, ID allocation, schema validation, ontology constraints, threshold application, access control, task deduplication, schedule calculation, transaction handling, graph writes, audit logging, versioning, and rollback/compensation. Similarity indexes and models retrieve candidates; they do not determine canonical identity by themselves.

**Mutation rule:** agents emit an IR proposal; deterministic validators check it; approval policy routes it; an authorized graph writer applies an approved, idempotent transaction. Rejected and pending proposals remain outside authoritative graph state, with their review history retained.

## 4. Ingestion and semantic interpretation

### 4.1 Document and table ingestion

1. Register source metadata and calculate a content hash.
2. Preserve original bytes in controlled storage; create a source version record.
3. Parse text, tables, headings, lists, footnotes, and layout. Retain page and row/column/cell coordinates.
4. Normalize whitespace or typography only in a separate matching view; retain the raw text exactly.
5. Segment into passages with contextual heading path and table headers.
6. Emit extraction candidates tied to stable passage IDs and offsets.

Flattening a table to plain prose is unsafe: a row may define asset scope, frequency, and evidence for all its cells. The benchmark document in `vyra_grc_intelligence_benchmark.md` is a working example of that risk.

### 4.2 Semantic extraction

Extraction should capture at least:

- Mention type: framework, requirement, asset, activity, evidence, control, schedule, taxonomy term, or reference.
- Deontic force and modality when present; do not infer stronger language than the source contains.
- Action, object, target, scope, actor, frequency, timing, conditions, negation, exception, and source wording.
- Evidence/control phrases verbatim, even where their operational meaning is unclear.
- Explicit applicability statements separately from missing content.
- Table-derived context and location.

NER is useful for candidate spans but does not establish obligation structure, entity identity, legal meaning, or applicability. Use layout-aware extraction, relation extraction, coreference, controlled rules, and human adjudication for consequential ambiguities.

## 5. Reference resolution, canonical registry, and entity resolution

### 5.1 Canonical entity registry

Maintain stable IDs, preferred labels, aliases, definitions, type, scope, lifecycle, owner, and version for canonical entities. Registry namespaces should include at least `Requirement`, `Control`, `Activity`, `EvidenceType`, `AssetClass`, `SchedulePattern`, and `TaxonomyTerm`. Source-specific mentions are never overwritten by registry labels.

### 5.2 Resolution sequence

1. Detect full noun phrase, alias, acronym, pronoun, comparative, or discourse reference.
2. Retrieve candidate entities from exact/alias indexes, lexical search, taxonomy constraints, and semantic search.
3. Compare action, object, test method, target/parameter, asset scope, evidence output, and other material qualifiers.
4. Resolve explicit coreference (“same emission test”) to a prior mention where the antecedent is unambiguous.
5. Score each candidate by decision dimension and preserve feature-level evidence.
6. Block or reduce a match when material qualifiers conflict, even if words are similar.
7. Auto-link only under calibrated policy; otherwise retain `UNKNOWN`/unresolved candidates and request review.
8. Create a new canonical entity only after candidate search and duplicate checks.

“Same emission test” should normally create a new mention and source assertion that points to an existing canonical activity if the antecedent and test scope agree. Do not collapse distinct methods or parameters solely because their labels are similar. `SAME_AS` is identity; `SIMILAR_TO` is not identity.

## 6. Ontology, taxonomy, and cross-framework correlation

Keep ontology classes and relationship semantics stable; keep classification vocabularies managed and versioned. Model an obligation as a source-grounded requirement. Model reusable work as an `Activity`; its operational occurrence is a `Task`. Model the produced or referenced record as `Evidence`/`EvidenceType`. A control is an organizational measure, not a synonym for the task used to execute it.

Cross-framework correlation should express the type and basis of mapping, not erase the original obligations. Two requirements may share an activity or control without being equivalent. Store the direction, scope, version, evidence, confidence, and reviewer decision for each mapping.

## 7. Data collection, inference, and evidencing

The data lifecycle is a core platform capability, not a by-product of task completion. One collection may serve several obligations, and one obligation may require several observations, transformations, and evidence artifacts. The graph must preserve those paths without implying that reuse automatically makes the data adequate.

```mermaid
flowchart LR
  O[Applicable obligation] --> CP[Collection plan]
  CP --> CE[Collection event]
  CE --> DO[Data observations]
  DO --> INF[Inference / calculation]
  DO --> EP[Evidence package]
  INF --> EP
  EP --> AS[Assurance assertion]
  AS --> O
  DO -->|REUSES_DATA| O2[Other obligation]
  EP -->|REUSES_EVIDENCE| O2
```

### 7.1 Distinct lifecycle concepts

| Concept | Meaning | Example |
|---|---|---|
| `CollectionPlan` | A governed definition of what to collect, scope, source, method, cadence, quality rules, and intended uses | Read a fuel meter monthly for the Boiler |
| `CollectionEvent` | One actual attempt/run with timestamp, actor/system, method version, scope, and outcome | Meter readings taken for March |
| `DataObservation` | An atomic measured/reported fact with value, unit, subject, time interval, and quality state | 1,240 litres of fuel during a stated interval |
| `Dataset` | A bounded set of observations with schema, period, lineage, and access policy | Monthly fuel readings for a facility |
| `Inference` | A reproducible transformation or conclusion over input observations | Emissions calculation from fuel data and a factor |
| `EvidenceRecord` | A source artifact or system record that substantiates collection or a result | Meter log, signed report, certificate, API event |
| `EvidencePackage` | A curated, obligation-scoped package of source records, observations, and inferences | Audit-ready support for a disclosure |
| `AssuranceAssertion` | A claim about obligation satisfaction, coverage, or control performance with supporting lineage | The reporting-period calculation is supported by reviewed readings |

These distinctions complement, rather than replace, v6 `Signal`, `Measurement`, `Evidence`, `Document`, `Log`, `Report`, `Task`, and `Schedule`. A migration should map existing `Measurement` nodes into `DataObservation` semantics only after checking deployed meanings. Avoid duplicate labels where a v6 node already has the required semantics; extend with typed properties/relations or introduce a proposed label through a versioned schema change.

### 7.2 Collection and reuse rules

1. Derive collection plans from approved applicable obligations, controls, and enterprise context; never create collection demand from an unapproved inference.
2. Bind a collection event to its plan, actor/source, time window, method version, scope, and quality checks.
3. Store observations with units, subject, measured period, event time, ingestion time, source locator, and quality status. Keep the raw source and normalized value.
4. Permit the same observation, dataset, event, or evidence record to support multiple obligations when each obligation's scope, period, quality, authority, and retention rules are satisfied.
5. Record reuse explicitly as `REUSES_DATA` or `REUSES_EVIDENCE`. Reuse of an activity type is a separate relation and does not prove reuse of a data artifact.
6. Keep transformations as versioned `Inference` records with input IDs, formula/code/model version, parameters, assumptions, uncertainty, output units, and validation state.
7. Build evidence packages from the complete lineage. A generated summary is not a substitute for its underlying source records.
8. Evaluate evidence fitness per obligation and reporting period. A shared data point may be valid for one purpose and insufficient for another.
9. Preserve corrections as new observations or superseding versions; do not overwrite the original reported value or its provenance.

### 7.3 Proposed collection and inference agent boundaries

Collection planning agents may propose required observations and reuse candidates. Deterministic connectors and schedulers execute approved plans, enforce access, record collection events, and validate units/schema. Inference agents may choose among governed tools and explain candidate derivations; deterministic calculation services execute approved formulas and persist reproducible results. Assurance agents assemble claims from approved lineage. An agent cannot manufacture a measurement, silently adjust a source value, or mark an obligation satisfied without the applicable validation/approval policy.

### 7.4 Reuse example

If one fuel log supports a GHG disclosure and an energy-intensity disclosure, preserve the measured fuel data once, then link each obligation to its actual derivation and evidence package. The calculations can differ even though their input is shared. The benchmark phrase `Fuel log (reused)` is not enough to decide whether the reused unit is the same file, same observations, or copied data; it should enter as an unresolved reuse proposal until adjudicated.

## 8. Activity, evidence reuse, and work planning

Use separate concepts for:

- **Activity definition:** reusable kind of work, e.g. an emissions test.
- **Task/execution:** a specific planned or completed instance, with owner, dates, status, and schedule.
- **Evidence type:** expected kind of proof, e.g. test report or log.
- **Evidence record:** an actual versioned artifact or observation.
- **Data reuse:** reuse of underlying values/data for a different disclosure or calculation.

“Fuel log reused” may indicate the same evidence artifact supports multiple obligations, but the precise reuse semantics depend on source context. Store `REUSES_EVIDENCE` for reused evidence artifacts and `REUSES_DATA` for reused underlying data; do not infer that one activity is the same as another. Reuse does not automatically satisfy independent retention, quality, or reporting requirements.

Task scheduling belongs to an execution plan. A requirement or activity may state a recurrence, while a task has a concrete due date and schedule assignment. Do not make each mention a new task or use task identity as canonical activity identity. Generate task instances through deterministic planning with a deduplication key such as `(asset, activity, period, scope)` and allow distinct obligations to link to the shared execution when policy permits.

## 9. Provenance, confidence, validation, and graph mutation governance

### Provenance

Every assertion and proposed relation should carry source document/version, passage locator, raw text or span, source hash, extraction method, model/rule version, timestamp, and any transformation history. Distinguish “asserted by source,” “inferred by model,” “mapped by rule,” and “approved by reviewer.”

### Confidence

Keep separate confidence values for mention extraction, type classification, relation extraction, reference resolution, taxonomy mapping, cross-framework mapping, and applicability. Calibrate by task and domain. A single overall score hides failure modes. Confidence is ranking evidence, not a legal conclusion.

### Validation and approvals

- Validate IDs, relationship domains/ranges, required provenance, type constraints, and temporal fields deterministically.
- Check duplicate candidates, contradictory qualifiers, source version changes, and rejected-link history.
- Require human approval for legal interpretation, uncertain applicability, material entity merges, high-impact cross-framework equivalence, and ambiguity with operational consequences.
- Present reviewers with exact source excerpt, neighboring context, candidates, decision dimensions, proposed impact, and alternatives.
- Record reviewer, role, rationale, timestamp, policy version, and superseding decision.

### Graph mutation governance

Use staged proposals and transactional writes. Restrict graph writer credentials to validated change-set APIs. Make writes idempotent, append or version assertions rather than silently overwriting, and provide rollback/compensation. Accepted facts remain attributable to their source or curator. Keep rejected/pending records in an audit or proposal store and do not make them traversable as authoritative compliance state.

## 10. Schema v6 baseline and proposed Neo4j extensions

The supplied **Vyra Graph Schema v6** describes existing/reference architecture elements below. Their presence in the reference document is not proof of production deployment.

### 10.1 Elements described by Vyra Graph Schema v6

- Layers: Infrastructure; Signals & Telemetry; Evidence; Risk & Compliance State; Execution; Control; Regulatory Knowledge; Agentic Automation.
- Nodes: `Enterprise`, `Site`, `Asset`, `Vendor`, `Service`, `DataPoint`, `Signal`, `Event`, `Measurement`, `Evidence`, `Document`, `Log`, `Report`, `Risk`, `Incident`, `Audit`, `Checkpoint`, `Exception`, `Deviation`, `Program`, `Workflow`, `Task`, `Schedule`, `Control`, `Policy`, `ControlDomain`, `Jurisdiction`, `Framework`, `Act`, `Rule`, `Clause`, `Requirement`, `Agent`, `Remediation`.
- Relationships listed: `HAS_SITE`, `HAS_ASSET`, `PROVIDES`, `SUPPORTS`, `GENERATES`, `CREATES`, `TRIGGERS`, `PRODUCES`, `MITIGATES`, `CONTAINS`, `EVALUATES`, `SCHEDULED_BY`, `EXECUTES`, `IMPLEMENTED_BY`, `BELONGS_TO`, `EVALUATED_BY`, `DERIVED_FROM`, `PART_OF`, `GOVERNED_BY`, `MONITORS`, `GENERATES`, `EVALUATES`, and `EXECUTES`; plus traversal edges `CHILD`, `NEXT`, `PREV`. V6 examples also use `APPLIES_TO`, `RECORDED`, and `status`/`frequency` properties.
- The v6 reasoning chain is `Framework → Requirement → Control → Task → Evidence → Risk`.

### 10.2 Proposed extensions

Proposed labels: `SourceDocument`, `SourcePassage`, `Mention`, `Assertion`, `Activity`, `EvidenceType`, `TaxonomyTerm`, `ReviewDecision`, `ApplicabilityAssessment`, `RequirementVersion`, `CollectionPlan`, `CollectionEvent`, `DataObservation`, `Dataset`, `Inference`, `EvidenceRecord`, `EvidencePackage`, and `AssuranceAssertion`; optionally `CanonicalEntity` as a shared registry abstraction. Reuse existing labels where their meaning is clear; do not duplicate `Document` without an explicit distinction (e.g. source registry metadata vs evidence artifact).

Proposed relationships:

| Relationship | Meaning |
|---|---|
| `HAS_PASSAGE` | Source document contains an addressable passage |
| `OCCURS_IN` | Mention occurs in passage |
| `DENOTES` | Mention denotes a canonical entity |
| `COREFERS_WITH` | Mention is a discourse reference to another mention |
| `ASSERTS` | Passage/source supports an assertion |
| `REQUIRES_ACTIVITY` | Requirement requires a reusable activity |
| `REQUIRES_EVIDENCE` | Requirement expects an evidence type or record |
| `PRODUCES` | Task/activity produces evidence |
| `HAS_COLLECTION_PLAN` | Obligation/control/workflow is served by a governed collection plan |
| `EXECUTED_AS` | Collection plan has a concrete collection event |
| `CONTAINS_OBSERVATION` | Collection event or dataset contains a data observation |
| `DERIVED_FROM` | Inference uses one or more source observations/datasets |
| `SUPPORTS_OBLIGATION` | Observation, inference, or evidence package supports an obligation for a stated scope/period |
| `EVIDENCED_BY` | Assurance assertion is substantiated by evidence package/records |
| `REUSES_EVIDENCE` | A separate requirement or execution reuses an evidence record |
| `REUSES_DATA` | A calculation/disclosure reuses underlying data |
| `SAME_AS` | Curated identity relation between canonical entities |
| `SIMILAR_TO` | Non-identity similarity relation |
| `SUB_ACTIVITY_OF` | Activity is a component of a broader activity/workflow |
| `DEPENDS_ON` | Execution or requirement depends on another item |
| `CLASSIFIED_AS` | Entity is classified by a taxonomy term |
| `APPLICABILITY_ASSESSED_BY` | Scope decision has a recorded assessment |
| `APPROVED_BY` / `REJECTED_BY` | Proposed assertion or relation has a review decision |
| `SUPERSEDES` | Version or source replaces an earlier one |

Use relationship properties or an `Assertion` node when provenance, confidence, validity, decision state, or conflicting claims must be represented. Avoid putting all meaning on bare edges without traceability.

Example node constraints (adapt to deployment conventions):

```cypher
CREATE CONSTRAINT source_document_id IF NOT EXISTS
FOR (n:SourceDocument) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT source_passage_id IF NOT EXISTS
FOR (n:SourcePassage) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT mention_id IF NOT EXISTS
FOR (n:Mention) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT assertion_id IF NOT EXISTS
FOR (n:Assertion) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT activity_id IF NOT EXISTS
FOR (n:Activity) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT evidence_type_id IF NOT EXISTS
FOR (n:EvidenceType) REQUIRE n.id IS UNIQUE;
```

## 11. Intermediate representation example

The IR separates what the source says, what the system extracted, and which canonical entities may be involved. Example for a “same emission test” mention:

```json
{
  "ir_version": "1.0",
  "source": {
    "document_id": "src-iso-sample-v1",
    "version": "working-sample",
    "content_hash": "sha256:...",
    "locator": {"table": 1, "row": "Boiler", "column": "ISO", "item": "01"}
  },
  "passage": {
    "passage_id": "p-iso-boiler-01",
    "raw_text": "Env. aspects evaluated [Annual] C: Aspect register + same emission test"
  },
  "mentions": [
    {"mention_id": "m-same-emission", "surface_form": "same emission test", "type_candidate": "ActivityReference", "offsets": null}
  ],
  "assertions": [
    {
      "assertion_id": "a-requires-emission-test",
      "subject": {"type": "Requirement", "candidate_id": "r-iso-boiler-env"},
      "predicate": "REQUIRES_ACTIVITY",
      "object": {"mention_id": "m-same-emission"},
      "qualifiers": {"frequency_text": "Annual", "frequency_normalized": {"period": "P1Y", "status": "candidate"}},
      "provenance": {"passage_id": "p-iso-boiler-01", "source_hash": "sha256:..."},
      "confidence": {"relation": 0.86, "frequency": 0.93}
    }
  ],
  "resolution": {
    "mention_id": "m-same-emission",
    "candidates": [{"entity_id": "act-emissions-test-001", "relation": "SAME_AS", "score": 0.91, "evidence": ["explicit_reuse_wording", "compatible_context"]}],
    "status": "needs_antecedent_validation"
  },
  "governance": {"state": "PROPOSED", "requires_human_approval": true, "policy_version": "resolution-policy-1"}
}
```

This is illustrative. The evidence in the working table does not by itself prove an exact identity with every other emission test; a human may need to adjudicate scope, parameters, and method.

## 12. Suggested technology stack

Technology choices are proposals, not product commitments. Keep interfaces replaceable.

- **Source storage:** object store with immutable versions, hashes, access control, and retention policy.
- **Parsing:** format-specific PDF/Office/HTML parsers, OCR where needed, and table-aware extraction.
- **Orchestration:** durable workflow engine/queue for retries, idempotency keys, human wait states, and audit events.
- **Semantic extraction:** model gateway with structured JSON output and schema validation; deterministic extractors for reliable patterns.
- **Search and resolution:** exact/alias database indexes plus lexical and vector retrieval; graph queries for neighborhood/context; separate resolver service.
- **Canonical system of record:** Neo4j or compatible property graph for approved connected knowledge; relational store may hold workflow state, review queues, and source job metadata.
- **Validation:** schema registry, JSON Schema/typed contracts, rules engine, policy service, and unit-level deterministic checks.
- **Execution:** task/workflow service that owns concrete schedules and task identity; event bus for completion and evidence registration.
- **Observability:** trace IDs across source → extraction → review → graph write; metrics by stage, model, policy, source version.
- **Security:** tenant and source-level authorization, encryption, least-privilege graph writer, secrets manager, and audit retention.

## 13. Implementation phases

| Phase | Work | Exit criterion |
|---|---|---|
| 0. Vocabulary and governance | Define entity identity rules, relation semantics, evidence reuse, applicability, review roles, and ambiguity policy | Approved small ontology and decision policy |
| 1. Source registry | Versioned sources, hashes, stable passage locators, layout-aware parsing | Every proposal points to exact source location |
| 2. IR and extraction | Extract requirement/action/scope/frequency/evidence candidates without authoritative graph writes | Reviewable, schema-valid IR for representative files |
| 3. Canonical registry and resolution | Exact/alias matching, candidate retrieval, coreference, contradiction checks, abstention | Benchmark demonstrates safe reuse and avoids unsupported merges |
| 4. Validation and graph mutation | Staged change sets, approval records, transactional upserts, versioning, audit/rollback | Approved proposals can be promoted and traced end-to-end |
| 5. Collection and inference | Model plans/events/observations/derivations; connect governed connectors and reproducible calculation services | Shared observations can support multiple scoped obligations with end-to-end lineage |
| 6. Planning, evidence, and assurance | Separate activity definition from scheduled task; package evidence and evaluate support for each obligation | Reuse is explicit and evidence fitness is evaluated per obligation |
| 7. Evaluation and operations | Run benchmark and regression tests; monitor drift, review overturns, duplicate/merge errors | Release thresholds and recurring evaluation are established |

## 14. Key operational safeguards

- Treat source interpretation and legal/regulatory correctness as separate questions.
- Never infer “not applicable” from an empty or absent row.
- Do not let “similar” become “same” without identity evidence.
- Keep unresolved assertions queryable as proposals but out of authoritative posture calculations.
- Reprocess changed sources as new versions and retain prior valid-time and transaction-time history.
- Make reviewer corrections structured labels; do not silently convert all edits into training truth.
- Use the benchmark in the companion document as a synthetic/working challenge set, not a legal source of truth.

## 15. Fit with Vyra's foundation and critical architecture questions

The supplied `.design/foundation.md` is broader than an ingestion architecture. It defines Vyra as an agentic GRC platform built around two compounding central assets—the regulatory **Catalog** and **Collective Intelligence**—and three permanent concerns (**Catalog**, **Operational Context**, and **Intelligence**) plus **Onboarding** as a transition/proving phase. It also defines a seven-layer operating model, five graph domains, a shared graph, autonomy levels, a decision gate, tenant isolation, central catalog sync, and evidenced cutover. This document specializes the Intelligence substrate at the boundary with Catalog and Operational Context; it should not be used as the complete Vyra platform blueprint.

### Critical assessment of the foundation

The foundation's strongest architectural move is the separation of regulatory knowledge, enterprise-specific context, and intelligence, while keeping applicability, provenance, and decision authority explicit. The same separation makes the platform extensible and allows shared catalog content to improve without letting one tenant's context mutate another's. Its insistence on source traceability, versioning, explicit unknown/gap states, and autonomy earned by measured performance is appropriate for consequential GRC decisions.

Several parts still need resolution before the foundation can function as an implementation contract:

1. **The v6 schema does not yet express the foundation's guarantees.** v6 has Framework/Requirement/Control/Task/Evidence and signal/measurement concepts, but the foundation requires Catalog versus Enterprise identity, central catalog versions and sync runs, applicability assessments, decision/approval records, confidence/origin, tenant overlays, and collective intelligence. These need a governed schema and migration plan, not only prose.
2. **The seven operational layers, five graph domains, three permanent concerns, and v6's eight technical layers are different decompositions.** Give each decomposition a distinct name and define a mapping, so teams do not treat them as competing layer diagrams.
3. **“The graph is the only integration bus” is too strong if interpreted literally.** A shared graph can be the shared state and coordination substrate; APIs, durable queues/events, and deterministic services remain appropriate for transport, retries, backpressure, and connector isolation. Agents can coordinate through graph state without making the graph responsible for every integration concern.
4. **Catalog sync semantics need conflict rules.** Additive merges protect tenant annotations from clobbering, but they do not define field ownership, catalog deletion/supersession, conflicting edits, schema evolution, or how a tenant override is surfaced. Establish source-of-truth ownership per property/edge and sync conflict policy.
5. **Collective intelligence needs a threat model.** “Typed, identifier-free patterns” and corroboration across N tenants are useful constraints but do not alone prevent re-identification, membership inference, poisoning, or sensitive pattern leakage. Specify opt-in, minimization, privacy review, poisoning defenses, release thresholds, and tenant withdrawal semantics.
6. **Evidence generation should be reconciled with evidence acquisition.** Assurance packages may be generated from graph lineage, but many evidence items originate in external systems, human attestations, sensors, or documents. Model collection and evidence capture as first-class events; distinguish artifact from observation and inference.
7. **Mandatory cutover needs a governed safety exception path.** A committed proving window and overdue state prevent endless parallel operation. Still define what happens when a legal, safety, vendor, or platform limitation makes cutover unsafe: explicit escalation, owner, evidence, time limit, and decision authority—without disguising the condition as success.
8. **Autonomy should be measured by decision class and consequence.** Agreement rate alone can reward conformity while missing asymmetric harm (for example, false non-applicability). Use calibrated error costs, coverage/selective risk, drift triggers, override quality, and revocation criteria.
9. **Learning and centralization require data lineage and tenant boundaries.** Human corrections should not automatically become catalog truth or central training data. Track consent, provenance, adjudication, model/data lineage, retention, and whether feedback stays tenant-local or contributes to a central pattern.
10. **The commercial narrative is not implementation evidence.** Market-wide claims and claims that incumbents do not reason should be treated as hypotheses requiring research. Keep capability requirements, product positioning, and verified implementation status in separate documents, as the foundation itself recommends.

These are refinements, not reasons to abandon the foundation's direction. The architectural consequence is that data collection, inference, and evidence lineage belong in the core intelligence substrate alongside catalog interpretation and enterprise-context reasoning.

### Naming recommendation

Use **GRC Intelligence Substrate** for the platform component and **Foundational Architecture** for this design document. “Inference engine” describes one capability; “indexing engine” and “cataloging engine” understate reasoning, operational context, data reuse, evidence, assurance, and controlled action. “Agentic GRC platform architecture” describes the full platform and should be reserved for a broader document that reconciles this substrate with onboarding, operational context, planning, oversight, risk, central catalog distribution, and collective intelligence.

## 16. Reference traceability

This proposal is grounded in the supplied `sources/vyra_graph_schema_v6_platform_architecture.md`, which describes the v6 layers, labels, relationships, and traversal patterns. It is also consistent with the current “Ontology and Taxonomy Mapping” conversation: the user emphasized resolving “same emission test” as a reuse/coreference case rather than creating a new activity. The detailed earlier assistant response was not available as readable message content; this document is a standalone proposed design, not a verbatim reconstruction. The base benchmark is separately transcribed in `vyra_grc_intelligence_benchmark.md` from the uploaded `sample.md` attachment.
