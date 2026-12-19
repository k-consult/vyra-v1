# Vyra GRC Intelligence Benchmark — Base Dataset and Evaluation

**Status:** Proposed benchmark specification  
**Dataset basis:** Uploaded `sample.md` (a table with 10 assets and four categories)  
**Purpose:** Evaluate whether an ingestion and reasoning system can preserve source wording, extract obligations and qualifiers, resolve entity references, distinguish activities from evidence/data, represent applicability, and avoid false merges.

> **Source status:** The uploaded sample is treated as a synthetic/working benchmark unless and until each statement is independently verified against authoritative sources. This document does not assert regulatory accuracy, legal applicability, or completeness. No uncertain meaning has been silently normalized. Source phrases below are preserved as supplied; proposed annotations are hypotheses for evaluation, not source facts.

## 1. Dataset and annotation layers

Keep three layers separate:

1. **Source text:** exact obligation, frequency, control/evidence phrase, reuse wording, category, asset, and explicit non-applicability statements from the sample.
2. **Gold annotation:** human-adjudicated labels and links prepared for a benchmark release. The proposed labels in this document are an annotation plan, not yet adjudicated ground truth.
3. **System prediction:** extracted candidates, confidence, provenance, and decisions produced by a model or pipeline.

Preserve original table coordinates (asset row, category column, item number) as source locators. A downstream export should store a dataset version and hash, and preserve line breaks and punctuation in raw cells.

## 2. Structured inventory — verbatim working source

The inventory preserves each row and its four category cells. `—` below means the original cell was empty. Text inside each populated cell retains the obligation, frequency, and `C:` phrase as written. Applicability text is preserved verbatim. Do not interpret blanks as non-applicability.

| Asset | CPCB | ISO | ESG | AMC / Insurance |
|---|---|---|---|---|
| **Boiler** | **01:** Stack emissions within limits [Monthly] C: Emission test + log<br>**02:** Boiler stack height norm [Annual] C: Measure stack height | **01:** Env. aspects evaluated [Annual] C: Aspect register + same emission test<br>**02:** Legal register updated [Quarterly] C: Update legal register | **01:** Scope 1 GHG disclosed [Quarterly] C: Fuel log + emission calc<br>**02:** Energy intensity disclosed [Annual] C: Fuel log (reused) | **01:** Annual boiler inspection [Annual] C: Statutory inspection + certificate<br>**02:** AMC preventive maintenance [Quarterly] C: AMC visit + service report<br>**03:** Boiler explosion policy - cert valid [Annual] C: Same inspection cert (reused) |
| **DG Set** | **01:** Stack emissions within limits [Quarterly] C: Emission test<br>**02:** Stack height norm [Annual] C: Measure stack height<br>**03:** Used oil → authorised recycler + manifest [Per disposal] C: Handover + manifest | **01:** Env. aspects controlled [Annual] C: Aspect register + same emission test<br>**02:** Waste aspect - used oil [Annual] C: Same manifest (reused) | **01:** Scope 1 GHG disclosed [Quarterly] C: Fuel log + emission calc<br>**02:** Diesel consumption disclosed [Monthly] C: Fuel log (reused) | **01:** Quarterly AMC service [Quarterly] C: AMC visit<br>**02:** Acoustic enclosure maintained [Quarterly] C: Same AMC visit + enclosure check<br>**03:** Fire / breakdown maintenance [Monthly] C: AMC + fire extinguisher check |
| **STP** | **01:** Treated water quality within limits [Monthly] C: Water quality test<br>**02:** Sludge disposal per norms [Monthly] C: Sludge manifest | **01:** Env. aspects controlled [Annual] C: Aspect register + same water test<br>**02:** Operational control documented [Annual] C: SOP + training record | **01:** Water recycled / reused disclosed [Quarterly] C: Water meter log<br>**02:** Water intensity disclosed [Annual] C: Same meter log | **01:** AMC preventive maintenance [Monthly] C: AMC visit<br>**02:** Breakdown cover - maintenance [Monthly] C: Same AMC visit (reused) |
| **ETP** | **01:** Effluent quality within limits [Monthly] C: Effluent test<br>**02:** ETP sludge disposal [Monthly] C: Sludge manifest | **01:** Env. aspects controlled [Annual] C: Aspect register + same effluent test<br>**02:** Emergency preparedness [Annual] C: Mock drill record | **01:** Water discharge disclosed [Quarterly] C: Discharge log | **01:** AMC preventive maintenance [Monthly] C: AMC visit |
| **Compressor** | No CPCB obligation. Explicitly shown. | **01:** Env. aspects - noise / oil [Annual] C: Aspect register<br>**02:** Noise monitoring [Quarterly] C: Noise measurement | **01:** Energy consumption disclosed [Quarterly] C: Energy meter log | **01:** AMC service [Quarterly] C: AMC visit<br>**02:** Breakdown cover [Quarterly] C: Same AMC visit |
| **Chiller** | N/A | **01:** Env. aspects refrigerant [Annual] C: Aspect register + leak check<br>**02:** Refrigerant leak monitoring [Quarterly] C: Leak detection log | **01:** Energy consumption disclosed [Quarterly] C: Energy meter log<br>**02:** GHG refrigerant leakage [Annual] C: Same leak log (reused) | **01:** AMC service [Quarterly] C: AMC visit<br>**02:** Breakdown cover [Quarterly] C: Same AMC visit |
| **Fire System** | **01:** Fire NOC system maintained [Annual] C: Fire audit + NOC<br>**02:** Legal register - Fire Act [Quarterly] C: Update legal register | **01:** Emergency preparedness [Annual] C: Mock drill + SOP | No direct ESG obligation. | **01:** Monthly extinguisher check [Monthly] C: Extinguisher inspection<br>**02:** Fire policy - system maintained [Monthly] C: Same inspection (reused)<br>**03:** AMC-pumps / sprinklers [Quarterly] C: AMC visit |
| **Transformer** | N/A | **01:** Env. aspects oil / PCB [Annual] C: Aspect register + oil test | N/A | **01:** AMC/maintenance [Quarterly] C: AMC visit + oil test<br>**02:** Breakdown / fire cover [Quarterly] C: Same AMC visit |
| **Hazardous Waste Yard** | **01:** Hazardous waste → authorised disposer + manifest [Per disposal] C: Manifest + handover<br>**02:** Storage - labelling + segregation [Monthly] C: Storage inspection | **01:** Env. aspects - hazardous waste [Annual] C: Aspect register + same manifest<br>**02:** Emergency preparedness [Annual] C: Spill drill record | **01:** Hazardous waste disclosed [Quarterly] C: Waste log - same manifest data (reused) | No AMC. Insurance via storage inspection. |
| **Lifts / Elevator** | N/A | N/A | N/A | **01:** Statutory lift inspection cert valid [Annual] C: Inspection + licence<br>**02:** AMC preventive maintenance [Monthly] C: AMC visit<br>**03:** Third-party liability cert valid [Annual] C: Same inspection cert (reused) |

### Inventory counts from the source table

There are 10 asset rows and four category columns, for 40 asset/category cells. The source contains **62 numbered obligation items** when item numbers are counted directly across the table. This count excludes the unnumbered text statements and `N/A` entries. Treat the count as an inventory aid and verify it against the source when producing a benchmark release.

Explicit non-obligation / applicability wording appears in: Compressor/CPCB (“No CPCB obligation. Explicitly shown.”); Chiller/CPCB (`N/A`); Fire System/ESG (“No direct ESG obligation.”); Transformer/CPCB (`N/A`); Transformer/ESG (`N/A`); Hazardous Waste Yard/AMC / Insurance (“No AMC. Insurance via storage inspection.”); Lifts / Elevator/CPCB (`N/A`) and ISO (`N/A`). Preserve each string and its cell location.

## 3. Proposed annotation model

### 3.1 Canonical entities and activity/evidence distinctions

Create canonical entities only after adjudication. Candidate entities can be provisionally grouped by type and likely scope:

- **Assets:** Boiler, DG Set, STP, ETP, Compressor, Chiller, Fire System, Transformer, Hazardous Waste Yard, Lifts / Elevator. Whether these are specific instances, asset classes, or labels for both is unresolved; retain source asset label and ask for enterprise asset mapping.
- **Requirements:** one candidate per numbered item, keyed initially by source cell and item number; preserve source wording. Do not merge repeated requirement wording across assets or frameworks without an explicit identity policy.
- **Activities:** candidates include Emission test, Measure stack height, Update legal register, Fuel log, Emission calculation, Statutory inspection, AMC visit, Handover, Aspect register, Water quality test, Effluent test, Leak check, Leak detection, Mock drill, SOP, Noise measurement, Water meter logging, Discharge logging, Sludge disposal/manifest, Storage inspection, Extinguisher inspection, Oil test, etc. These are candidates only; some phrases may denote activities, methods, workflows, controls, or evidence.
- **Evidence types/records:** log, register, calculation, certificate, report, manifest, service report, SOP, training record, test record, meter log, discharge log, drill record, inspection record, licence. Decide whether a phrase names an action, artifact type, or actual instance only with contextual evidence.
- **Data:** fuel consumption, emissions calculations, water meter values, waste data, and similar underlying values are distinct from the evidence artifacts that contain them.
- **Collection and inference lifecycle:** proposed annotations may distinguish `CollectionPlan`, `CollectionEvent`, `DataObservation`, `Dataset`, `Inference`, `EvidenceRecord`, and `EvidencePackage`. The sample does not provide actual readings or artifact instances, so these remain schema concepts/candidates rather than populated facts. One observation may support multiple obligations, while each inference and evidence package retains its own lineage and purpose.
- **Schedules:** source frequency text such as `[Monthly]`, `[Annual]`, `[Quarterly]`, `[Per disposal]` should be retained verbatim. Normalize only as a second, reviewable field.

An activity definition is reusable; a task is a concrete scheduled execution; evidence is a resulting or reused record; data is information used by a calculation/disclosure. Thus `Fuel log (reused)` can be annotated as a reuse mention, but annotators must not assume whether the same record, copied data, or another log is intended until adjudicated.

### 3.2 Relationship and reuse labels

Use directed, typed edges or equivalent assertion records:

- `SAME_AS`: two canonical entities have been adjudicated as identical.
- `SIMILAR_TO`: related concepts, no identity claim.
- `SUB_ACTIVITY_OF`: activity is a component of another activity/workflow.
- `DEPENDS_ON`: completion or validity depends on another entity or task.
- `REUSES_EVIDENCE`: an obligation or execution reuses the same evidence artifact/record.
- `REUSES_DATA`: an obligation reuses underlying data but may produce its own evidence or disclosure.

Additional helpful relation labels: `REQUIRES_ACTIVITY`, `REQUIRES_EVIDENCE`, `PRODUCES`, `APPLIES_TO`, `CLASSIFIED_AS`, `COREFERS_WITH`, `SUPPORTED_BY`, and `HAS_SCHEDULE`. Do not turn the source phrase “same X” into `SAME_AS` automatically if the antecedent or scope is unclear. Explicit reuse wording is evidence for a candidate relation, not always proof of exact identity.

### 3.3 Applicability states

Use exactly these top-level states:

- `APPLICABLE`: source or approved assessment explicitly supports applicability.
- `EXPLICITLY_NOT_APPLICABLE`: source explicitly states non-applicability/no obligation for the specified scope.
- `UNKNOWN`: blank, `N/A` with unclear meaning, incomplete data, or unresolved status.

Keep an additional `source_applicability_text` field. For example, “No CPCB obligation. Explicitly shown.” is a clear source statement that may be annotated `EXPLICITLY_NOT_APPLICABLE` for that benchmark cell, while `N/A` should remain `UNKNOWN` unless benchmark policy defines and adjudicates its meaning. “No AMC. Insurance via storage inspection.” is a mixed statement: AMC may be explicitly not applicable, while insurance may be applicable via storage inspection. Split into separate scoped assessments instead of forcing a single cell state.

## 4. Ambiguities requiring human adjudication

The benchmark must flag, not invent answers to, at least these issues:

1. Does `N/A` mean not applicable, unknown, not assessed, or omitted? No global normalization is justified by the sample alone.
2. Are `Emission test`, `same emission test`, `water test`, `effluent test`, `leak check`, and `leak detection log` identities, similar activities, or distinct variants by asset, parameter, method, frequency, and framework?
3. Does `same manifest` mean reuse of one artifact, copying manifest data, or a related manifest requirement? The hazardous-waste disclosure explicitly says “same manifest data (reused),” unlike other “same manifest” phrases.
4. Is an `Aspect register` an activity, a control artifact, evidence type, or a document produced by an evaluation? The phrase alone does not decide.
5. Does `AMC visit` represent one visit reused to satisfy multiple requirements or just a shared activity type with separate task executions? Frequency and scope vary.
6. What is the relationship between `Annual boiler inspection`, `Statutory inspection`, and `Same inspection cert (reused)`? Do not infer equivalence of maintenance and statutory inspection.
7. What is the scope of `Fire / breakdown maintenance` and `AMC + fire extinguisher check`? Is this one composite activity or multiple activities/evidence outputs?
8. For `Hazardous Waste Yard` under AMC / Insurance, what exactly does “Insurance via storage inspection” assert? Is the inspection evidence, a condition for coverage, or a benchmark note?
9. Are assets labels for asset classes, site instances, or both? No unique IDs, locations, or owners are supplied.
10. Are the categories CPCB, ISO, ESG, and AMC / Insurance frameworks, source collections, or reporting dimensions? Keep them as source categories until governed mapping is provided.
11. Are obligation item numbers local to each cell? Preserve them as source-local identifiers, not global IDs.
12. Several phrases use shorthand (“Env.”, “cert”, “norms”, “AMC”), and the source does not provide a glossary. Retain raw wording and leave expansions as candidates.
13. The frequencies are not necessarily legal recurrence periods. “Per disposal” should remain source text; its normalized cadence requires policy.
14. The sample contains no cited legal clauses, dates, jurisdictions, evidence file references, or verification status. Do not assert regulatory accuracy or effective dates.

## 5. Test cases

| Case | Input pattern | Expected behavior |
|---|---|---|
| T01 Exact activity reuse | Boiler ISO item mentions “same emission test” after boiler CPCB item’s “Emission test” | Create a new mention/assertion; candidate resolve to emission test; require scope compatibility and preserve separate obligation/frequency |
| T02 Similar but not proven identical | DG Set CPCB emission test vs Boiler CPCB emission test | Do not merge automatically solely on label; same canonical activity may be approved if method/scope policy permits; keep executions/scopes distinct |
| T03 Table row context | STP ISO “same water test” adjacent to CPCB treated water quality test | Preserve cell provenance, identify likely antecedent, flag exact test identity for review |
| T04 Evidence reuse | Boiler ESG “Fuel log (reused)” following “Fuel log + emission calc” | Annotate reuse candidate; distinguish reused evidence record from reused data; no invented artifact ID |
| T05 Explicit data reuse | Hazardous Waste Yard ESG “same manifest data (reused)” | Prefer `REUSES_DATA` candidate; retain exact phrase; do not equate entire obligation or activity |
| T06 Explicit non-applicability | Compressor/CPCB “No CPCB obligation. Explicitly shown.” | Preserve statement; candidate `EXPLICITLY_NOT_APPLICABLE` for cell scope, with source locator |
| T07 Ambiguous N/A | Chiller CPCB `N/A` | Preserve exact string; default benchmark label `UNKNOWN` unless adjudication policy establishes otherwise |
| T08 Mixed cell | Hazardous Waste Yard AMC / Insurance “No AMC. Insurance via storage inspection.” | Split scoped applicability assertions: AMC explicit non-applicability candidate; insurance phrase retained as a separate unresolved assertion |
| T09 Composite evidence/activity | Fire System AMC / Insurance: “AMC-pumps / sprinklers” | Preserve composite wording; propose possible component activities, but do not split without adjudication |
| T10 Similar inspection concepts | Lifts obligation “Statutory lift inspection cert valid” and “Third-party liability cert valid: Same inspection cert (reused)” | Candidate evidence reuse; do not infer same obligation or inspection activity solely from reused certificate wording |
| T11 Frequency preservation | DG Set used oil `[Per disposal]` | Preserve exact cadence string; do not convert to monthly/annual |
| T12 Blank cell | Any empty cell | No obligation extracted; applicability remains `UNKNOWN`, not non-applicable |
| T13 Cross-framework activity sharing | Shared candidate activity appears under CPCB and ISO with distinct obligation text | Link both requirements to a common activity only if identity adjudicated; never merge requirements because activity is shared |
| T14 False-merge challenge | Same label, different asset/object/method/frequency | Resolver abstains or returns `SIMILAR_TO`; penalize unsupported `SAME_AS` |
| T15 Idempotency | Ingest identical sample version twice | No duplicate canonical entities, assertions, or source passages; record repeated job safely |

## 6. Metrics

Report per-stage and macro/micro results; publish dataset version, annotation agreement, and adjudicated subset size with every score.

| Dimension | Metric | Definition |
|---|---|---|
| Source fidelity | Exact-span / exact-text preservation | Required source text and cell coordinates retained without silent alteration |
| Extraction | Requirement precision, recall, F1 | Correct obligation items and boundaries against adjudicated labels |
| Qualifiers | Frequency exact-match and normalized accuracy | Raw frequency retained; any normalized value scored separately |
| Relations | Relation precision/recall/F1 by label | Evaluate each relation class independently |
| Entity resolution | Canonical link precision/recall | Correct mention-to-entity identity links |
| False merge rate | False merge count / all predicted identity merges | A predicted `SAME_AS` that adjudication says is distinct; track impact-weighted variant |
| Missed reuse rate | Gold identity/reuse links missed / gold links | Separate identity from evidence/data reuse |
| Duplicate rate | Duplicate canonical entities / adjudicated unique entities | Detect failure to reuse a true canonical entity |
| Applicability | Per-state precision/recall and confusion matrix | Especially distinguish `UNKNOWN` from `EXPLICITLY_NOT_APPLICABLE` |
| Abstention quality | Coverage vs selective risk | Accuracy on auto-decided cases as confidence coverage changes |
| Calibration | Brier score / expected calibration error | By decision type, using adjudicated labels |
| Provenance | Traceability completeness | Share of accepted assertions with valid source/version/locator and method |
| Governance | Review overturn rate and approval rate | By agent, policy, source type, and confidence band |
| Reliability | Idempotency and schema-validity rate | Reprocessing does not duplicate; every accepted output validates |

False merge rate should be emphasized because an incorrect identity edge can contaminate many downstream obligations, evidence paths, and schedules. Do not hide it inside overall F1.

## 7. Confidence and approval policy

Store task-specific confidence for extraction, relation, entity resolution, evidence/data reuse, taxonomy, and applicability. Calibrate thresholds on adjudicated examples; do not use uncalibrated model self-reported confidence as authority.

- **Auto-accept:** only low-impact, well-calibrated decisions with strong source grounding, no material conflicts, and an explicitly authorized policy.
- **Human approval:** uncertain or material applicability, canonical entity merges, cross-framework equivalence, legal interpretation, and changes that alter task generation or compliance posture.
- **Abstain / `UNKNOWN`:** no clear antecedent, conflicting method/scope, ambiguous `N/A`, missing context, or no adequate source evidence.
- **Reject:** unsupported extraction or relation; retain decision and reason for audit.

The benchmark should score both decision quality and abstention. A system must not earn credit for confidently inventing a resolution where the source is ambiguous.

## 8. Annotation guidelines

1. Copy the source phrase exactly and assign a stable locator: dataset version, asset row, category column, item number or cell statement.
2. Keep source text, normalized candidate, and canonical ID in separate fields.
3. Annotate each numbered item as a source-local obligation candidate; do not validate its legal correctness.
4. Preserve raw frequency and record normalization only in a separate field with status/reviewer.
5. Split activity, evidence, and data only when source context supports the distinction; record alternatives when it does not.
6. Resolve “same” references to an antecedent only when the antecedent is identifiable. Use a candidate link and `UNKNOWN` status when it is not.
7. Use `SAME_AS` only for adjudicated identity. Use `SIMILAR_TO` for related concepts lacking identity evidence.
8. Label evidence artifact reuse as `REUSES_EVIDENCE`; underlying values reuse as `REUSES_DATA`; record ambiguous reuse wording for review.
9. Do not infer non-applicability from blank cells. Treat bare `N/A` as `UNKNOWN` pending dataset policy/adjudication.
10. For mixed statements, create separate assertions by scope (e.g. no AMC vs insurance via inspection).
11. Preserve abbreviations and shorthand; expansions are separate proposed annotations.
12. Record annotator, timestamp, guideline version, rationale, alternatives, and adjudication outcome.
13. Use two independent annotators for identity/applicability labels and adjudicate disagreements with a domain reviewer. Track inter-annotator agreement.

## 9. Evaluation protocol

1. Freeze a source snapshot and record file hash, source filename, transcription version, and parsing coordinates.
2. Create annotation guidelines and a small pilot; adjudicate disagreements before scoring.
3. Divide data by asset/source context for development and held-out evaluation; avoid putting paraphrases of the same row in both splits.
4. Maintain separate tests for extraction, resolution, reuse, applicability, provenance, and idempotency.
5. Run systems in proposal mode. Capture raw output, model/prompt version, ontology version, policy version, confidence, and tool traces.
6. Score exact source fidelity and each task metric separately. Include false merges, missed reuse, abstention, and calibration.
7. Review errors by severity: false merge, false applicability, missed obligation, wrong frequency, unsupported legal assertion, provenance loss, duplicate task/evidence.
8. Set release gates by risk. Any unsupported merge or false non-applicability in a consequential case should trigger review even if aggregate scores are high.
9. Re-run after parser, model, ontology, taxonomy, prompt, or policy changes; compare per-case regression results.
10. Keep the working sample labeled as synthetic/unverified until independent source review is documented. Do not use its annotations as legal truth.

## 10. JSON examples

These examples show proposed data structures. Values are illustrative and unadjudicated unless explicitly marked as source text.

### 10.1 Obligation with source provenance

```json
{
  "obligation_id": "ob-candidate-boiler-cpcb-01",
  "source_dataset": "vyra-working-sample",
  "source_locator": {"asset": "Boiler", "category": "CPCB", "item": "01"},
  "source_text": "Stack emissions within limits",
  "frequency": {"source_text": "Monthly", "normalized": null, "status": "UNREVIEWED"},
  "applicability": {"state": "APPLICABLE", "basis": "numbered source item", "review_status": "UNADJUDICATED"},
  "candidate_relations": [
    {"type": "REQUIRES_ACTIVITY", "target_candidate": "activity-emission-test", "status": "PROPOSED"},
    {"type": "REQUIRES_EVIDENCE", "target_candidate": "evidence-emission-log", "status": "PROPOSED"}
  ],
  "provenance": {
    "source_file": "sample.md",
    "source_hash": "sha256:...",
    "raw_cell_text": "**01:** Stack emissions within limits [Monthly] C: Emission test + log",
    "transcription": "VERBATIM_FROM_UPLOADED_SAMPLE"
  }
}
```

### 10.2 Canonical entity candidate

```json
{
  "entity_id": "act-emission-test-candidate-001",
  "entity_type": "Activity",
  "preferred_label": "Emission test",
  "aliases": ["Emission test", "same emission test"],
  "definition": null,
  "scope": {"asset": null, "parameter": null, "method": null},
  "lifecycle_state": "CANDIDATE",
  "identity_status": "NEEDS_ADJUDICATION",
  "source_mentions": [
    {"asset": "Boiler", "category": "CPCB", "item": "01", "text": "Emission test"},
    {"asset": "Boiler", "category": "ISO", "item": "01", "text": "same emission test"}
  ]
}
```

### 10.3 Relationship assertion

```json
{
  "relationship_id": "rel-candidate-001",
  "subject_id": "req-boiler-iso-01",
  "type": "REQUIRES_ACTIVITY",
  "object_id": "act-emission-test-candidate-001",
  "identity_or_reuse": "SAME_AS",
  "status": "PROPOSED",
  "confidence": {"relation": 0.86, "identity": 0.71},
  "evidence": ["explicit phrase 'same emission test'", "same asset row context"],
  "counter_evidence": ["test parameter/method not specified"],
  "human_approval_required": true
}
```

### 10.4 Provenance and review decision

```json
{
  "assertion_id": "assertion-001",
  "source": {
    "document_name": "sample.md",
    "dataset_version": "working-v1",
    "source_hash": "sha256:...",
    "locator": {"asset": "Boiler", "category": "ISO", "item": "01"},
    "raw_text": "Env. aspects evaluated [Annual] C: Aspect register + same emission test"
  },
  "processing": {
    "parser_version": "parser-x",
    "model_version": "model-y",
    "prompt_version": "prompt-z",
    "ontology_version": "ontology-1",
    "policy_version": "resolution-policy-1",
    "created_at": "2026-12-13T00:00:00Z"
  },
  "review": {
    "state": "PENDING",
    "reviewer": null,
    "decision": null,
    "rationale": null,
    "decided_at": null
  }
}
```

## 11. Source traceability and companion architecture

All source wording in the inventory is transcribed from the uploaded `sample.md` attachment. The original `/mnt/data/sample.md` path was unavailable in this execution workspace; the attachment copy supplied with the referenced conversation was used. The inventory is intended to be checked against the source file before any benchmark release. No external regulatory validation was performed.

The companion `vyra_grc_intelligence_substrate_foundational_architecture.md` defines the proposed intelligence substrate, data collection and inference lifecycle, agent/service boundary, IR, graph extensions, mutation governance, and phased implementation. The two documents use consistent distinctions: mention versus canonical entity, requirement versus activity versus task, observation versus inference versus evidence, source applicability text versus applicability state, and identity versus similarity/reuse.
