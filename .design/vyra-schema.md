# Vyra Schema — Graph Model Reference

Pure graph model: node types, relationship types, cardinality, and constraints. Extracted from `graph.md`, with build history, ingestion mechanics, feed inventories, seed-data counts, and narrative stripped out. For *how* the graph is populated, what's live vs. designed-but-not-built, sample queries, and document history, see `graph.md` directly — this document is schema only.

---

## Domains & Anchor Nodes

Five domains, one Neo4j property graph per tenant. Each domain answers one question and has one anchor node — the node type a traversal in that domain normally starts from.

| Domain | Question | Anchor node |
|---|---|---|
| Knowledge | What must be done? | `Regulation` |
| Operational | What is happening? | `Incident` |
| Intelligence | What do we understand? | `Finding` |
| Execution | What are we doing? | `Task` |
| Assurance | What can we prove? | `Evidence` |

Plus two structural, non-domain graphs: **Tenant Blueprint** (the per-tenant hierarchy metadata driving structure ingestion) and **Onboarding** (transitional — ratification/cutover tracking, not a permanent subject-matter domain).

Operating-loop node sequence: `Regulation → Clause → Obligation → Control → Asset → Signal/Incident → Finding → Risk → CAPA → Verification → Assurance`.

---

## Node Catalog

### Knowledge Graph

#### `Regulation`
Regulatory framework or standard that applies to the organization.

| Property | Type |
|---|---|
| id | string |
| name | string |
| version | string |
| status | string |
| authorityId | string — flat FK, traversable via `ISSUED_BY` |
| catalogVersion | string |
| effectiveFrom | datetime |
| supersededBy | string — self-referential; a repealed regulation is superseded, never deleted |
| ruleId | string — flat FK, traversable via `GOVERNED_BY` to `ApplicabilityRule` |

Dual origin: unlabeled (legacy) and `:Catalog`-labeled rows coexist on the same node type.

#### `Authority`
Regulatory body that issues or enforces a `Regulation`. Knowledge, `:Catalog`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| abbreviation | string |
| authorityType | string |
| jurisdictionId | string |

#### `Standard`
Industry/international standard — a `Clause`'s source document, alongside `Regulation`. Knowledge, `:Catalog`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| body | string |
| referenceDoc | string |
| version | string |

#### `Clause`
Belongs to exactly one of `Regulation` or `Standard` — `regulationId` XOR `standardId` populated, never both. Knowledge, `:Catalog`.

| Property | Type |
|---|---|
| id | string |
| sourceDocumentId | string — `'<RegulationID\|StandardID>-DOC'` |
| sourceAnchor | string — the in-document locator (e.g. `'Clause 12'`) |

#### `Obligation`
A compliance obligation defined by a `Clause`. Knowledge, `:Catalog`.

| Property | Type |
|---|---|
| id | string |
| mandatory | boolean |
| reportId | string — optional flat FK to `Report` |
| tags | string[] — backs full-text search; carries source attribution (e.g. `'CPCB'`) as a tag value, not a structural label |

An `Obligation` inherits its parent `Clause`'s source span — it has no independent document position.

#### `Report`
A recurring statutory filing requirement an `Obligation` names. Knowledge, `:Catalog` — amortized-once catalog data, not tenant-specific. Distinct from `ReportSubmission` (Assurance Graph), the tenant's actual per-period filing event.

| Property | Type |
|---|---|
| id | string |
| name | string |
| reportType | string |
| authorityId | string — flat FK; the traversable edge to `Authority` lives on `ReportSubmission` (`SUBMITTED_TO`), not here |
| cadenceUnit | string — periodic component (`month`, blank if purely event-triggered) |
| cadenceInterval | string |
| triggerCondition | string — event component (a filing can have a period, a trigger, or both) |
| cadenceRaw | string — original source text verbatim, kept alongside the structured split |
| tags | string[] |

#### `Control`
Policies, SOPs, and operational procedures that implement obligations.

| Property | Type |
|---|---|
| id | string |
| name | string |
| controlType | string — `Preventive` / `Detective` / `Corrective` |
| docType | string — `policy` / `sop`, independent of `controlType` |
| owner | string |
| obligationId | string — flat FK to `Obligation`, singular (one Control row implements exactly one Obligation; see Appendix B's `IMPLEMENTS`) |
| complianceAreaId | string — flat FK to `ComplianceArea` |
| riskId | string — flat FK, no dedicated relationship |
| clauseId / standardId / regulationId / authorityId | string — flat references, already reachable via `Obligation -> Clause -> Regulation/Standard` |
| status | string |

Four coexisting origins on this one node type, discriminated by label: unlabeled (legacy), `:Catalog`, `:AgentProposed` (created on approval of a `control-recommendation` Decision; excluded from coverage scoring until a verified-operational status transition exists), `:HumanProposed`.

#### `ComplianceArea`
Compliance domain taxonomy — shared vocabulary linking `Control` and `Asset`. Knowledge, `:Catalog`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| description | string |

#### `SubjectType`
Bridge vocabulary between an `Obligation`'s regulated subject and a tenant's own `Organisation`/`Facility`/`Asset`. Knowledge, `:Catalog`, reference data.

| Property | Type |
|---|---|
| id | string |
| name | string |
| bindsAt | string — `Organisation` \| `Facility` \| `Asset` \| `General` (`General` resolves to no tenant node type — descriptive vocabulary only, never a valid `OF_TYPE` target) |
| description | string |
| status | string — `active` \| `retired` |

Governing rule: a `SubjectType` row is legitimate only if a real `Obligation.BINDS_TO_TYPE` points at it — direction is obligation → vocabulary, never asset → vocabulary. Replicated into every tenant database (not centrally read) since `BINDS_TO_TYPE`/`OF_TYPE` joins against it in the same Cypher statement as tenant-local data.

#### `ApplicabilityAttribute`
A standard fact an `ApplicabilityRule` may test. Knowledge, `:Catalog`, reference data.

| Property | Type |
|---|---|
| id | string |
| name | string |
| dataType | string — `string` \| `number` \| `boolean` |
| unit | string |
| description | string |

#### `ApplicabilityRule`
Structured form of a regulation's applicability trigger. One rule per `Regulation`, reached via `GOVERNED_BY`. Knowledge, `:Catalog`, reference data.

| Property | Type |
|---|---|
| id | string |
| name | string |
| triggerRaw | string — verbatim source trigger text |
| ruleVersion | string |

Predicates are not a nested property (Neo4j can't store `[{attribute, op, value}]` as a property) — each predicate is a `TESTS` edge to an `ApplicabilityAttribute`, with `op`/`value` living on the edge.

---

### Execution Graph

#### `Task`
Compliance activities that must be performed to maintain or restore compliance.

| Property | Type |
|---|---|
| id | string |
| name | string |
| owner | string |
| frequency | string — `incident-driven` / `signal-driven` |
| priority | string |
| dueDate | datetime |
| workflowId | string — FK to `Workflow` (designed, not yet active) |
| evidenceRequired | string |
| controlIds / obligationIds | string[] — signal-driven Tasks only, since one Asset can match multiple Controls under one ComplianceArea |
| controlId | string — flat FK, singular, `:Catalog` rows only (one Task template implements exactly one Control) |
| status | string — fixed vocabulary: `open` / `in-progress` / `done` / `closed` |
| statusUpdatedAt | datetime |
| lastTriggeredAt | datetime — `:Catalog` rows only, non-Fixed-schedule tasks |
| evidenceMethod | string — `Lab` / `Manual Log` / `Mobile` / `IoT` / `Document` |
| vendorId | string — FK to `Vendor`, vendor-executed tasks (designed, not yet active) |

Signal-driven Tasks are written live by the events sink, not by batch ingest. Three coexisting origins: unlabeled (legacy), `:Catalog`, signal-driven (`TSK-SIG-*`, unlabeled).

#### `CAPA`
Corrective and preventive action triggered by a finding.

| Property | Type |
|---|---|
| id | string |
| name | string |
| owner | string |
| dueDate | datetime |
| findingId | string — FK to `Finding` |
| status | string |
| triggerCondition | string — the breach/exceedance condition that raised this CAPA |
| deviationApprovedBy | string — set when a CAPA can't close by `dueDate` and an extension is approved; the approver's `Person.id` |
| deviationDueBy | datetime — the new extended deadline |
| deviationReason | string |

#### `Verification`
Confirmation that a CAPA was executed and effective.

| Property | Type |
|---|---|
| id | string |
| name | string |
| outcome | string |
| verifiedAt | datetime |
| verifiedBy | string |
| capaId | string — FK to `CAPA` |
| status | string |

#### `Schedule`
Cadence for a `Task` (`Schedule -[:APPLIES_TO]-> Task`, `:Catalog`).

| Property | Type |
|---|---|
| id | string — 1:1 with Task |
| name | string |
| cadenceUnit | string — `hour` / `day` / `week` / `month` |
| cadenceInterval | string |
| anchorDate | string |
| taskId | string — FK to `Task` |

Event-driven Tasks (condition/sensor/risk/AI-triggered) get a `Task` but no `Schedule` — served by the Signal→Task path instead.

#### `Assignment` — designed, not yet active
Binds a `Task` (or a future non-Task action) to the `Actor` executing it, carrying the autonomy level for that specific piece of work. Modeled as its own node — not a bare edge property — so a re-leveling is a new, superseding `Assignment`, never an overwrite.

| Property | Type |
|---|---|
| id | string |
| autonomyLevel | int — `0`–`4` |
| assignedAt | datetime |
| supersededBy | string — self-referential |

Distinct from `Decision.autonomyLevel`, which records the level one proposal was made at; `Assignment` is the standing policy a Task/workflow is currently held at.

#### `Actor` — designed, not yet active
Polymorphic Human/Agent base — the same structural idiom as `Clause`'s polymorphic parent and the `:Catalog`/`:Enterprise` dual-label.

| Property | Type |
|---|---|
| id | string — `PER-...` (`:Human`) / `AGT-...` (`:Agent`) |
| kind | string — `Human` \| `Agent`, the dual-label discriminator |

`Person` (Operational Graph) is the only concrete human-actor node today; nothing plays the `:Agent` role yet.

---

### Operational Graph

#### `Incident`
The central operational node — an audit-triggered compliance incident.

| Property | Type |
|---|---|
| id | string |
| name | string |
| auditType | string |
| scheduleType | string — `Planned` / `Adhoc` |
| planningTime / auditTime / incidentTime | datetime |
| scope | string |
| businessUnit | string |
| escalationPath | string — free text; a partial structured chain (`ESCALATES_TO {order}`) sits alongside it |
| capturedBy / reviewedBy | string |
| closure | string |
| dashboardMetrics | string |
| continuousMonitoring | string |
| likelihood / severity / residualRisk | int |
| riskRating | string |
| facilityId / assetId / vendorId | string — flat FKs |
| status | string |

#### `Facility`
The compliance-bearing physical unit — the thing that gets inspected, audited, and licensed. Finer-grained physical position (site/building/zone/room) is modeled as attributes/instance-tree nodes, not a separate `Location` type — geography alone has no regulatory standing, `Facility` does.

| Property | Type |
|---|---|
| id | string |
| name | string |
| businessUnit | string |
| region | string |
| company | string |
| status | string |
| facilityType | string — `hospitality` / `healthcare` / `commercial` / `industrial` |

Dual origin: unlabeled (legacy) and `:Enterprise`-labeled coexist, non-colliding id spaces.

#### `Asset`
Equipment, systems, or infrastructure.

| Property | Type |
|---|---|
| id | string |
| name | string |
| assetType | string — controlled vocabulary |
| owner | string |
| facilityId | string — flat FK, also traversable via `LOCATED_AT` |
| vendorId | string |
| category | string — `:Enterprise` rows only |
| complianceAreaId | string — flat FK to `ComplianceArea`, mapped from `category` |
| status | string |

Location granularity below `Facility` is modeled as real `Building`/`Floor`/`Area` instance-tree nodes (Tenant Blueprint Graph), reachable by walking `BELONGS_TO` up from `Asset` — not flattened string properties on `Asset` itself.

#### `Organization`
Enterprise org unit (`:Enterprise`) — a Company/BusinessUnit/Department combination a `Role` belongs to. American spelling — distinct from the Tenant Blueprint Graph's British-spelled `Organisation`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| company | string |

#### `Role`
A job function within an `Organization` (`:Enterprise`).

| Property | Type |
|---|---|
| id | string |
| name | string |
| businessUnit | string |
| department | string |
| approvalAuthority | string — `Y` / `N` |
| organizationId | string — FK to `Organization` |

#### `Person`
A named individual.

| Property | Type |
|---|---|
| id | string |
| name | string |
| roleTitle | string |
| email | string |
| roleId | string — flat FK, traversable via `HAS_ROLE` where it resolves |
| status | string |

`WORKS_AT` is many-valued, not a single "home facility" — a person can appear at multiple facilities with no single base.

#### `Vendor`
Third-party supplier of assets or services.

| Property | Type |
|---|---|
| id | string |
| name | string |
| contactName | string |
| riskTier | string |
| status | string |

Dual origin: unlabeled (legacy) and `:Enterprise`-labeled, non-colliding id spaces.

#### `Contract`
A vendor service agreement (AMC/SLA). Kept as its own node rather than fields on `Vendor` — AMC start/expiry and SLA are contract-lifecycle facts (a vendor can hold multiple contracts/renewals over time), not vendor-identity facts. Operational graph, not Knowledge, despite the JTBD layer naming "Contracts" as a Knowledge-layer capability — its only real relationships are to `Vendor`/`Facility`/`Role`, all Operational-graph nodes.

| Property | Type |
|---|---|
| id | string — reuses the real Contract Reference value |
| name | string |
| serviceType | string |
| slaResponseTime | string |
| amcStartDate / amcExpiryDate | string |
| vendorId | string — FK to `Vendor` |
| coordinatorRoleId | string — FK to `Role` |
| effectiveFrom | datetime |
| supersededBy | string — self-referential |

Append-and-supersede: terms are never mutated in place. A proposal creates a `pending Decision {type: 'contract-proposal'}`; approval creates a **new** `Contract:HumanProposed` node; an amendment's only write to the prior node is `supersededBy`. No `Contract -> Control` link exists.

#### `Warranty`
A manufacturer/vendor warranty covering an `Asset` — sibling to `Contract`: same Operational-graph home, same append-and-supersede discipline, same Decision-gated propose/approve shape.

| Property | Type |
|---|---|
| id | string — `WAR-{decisionId}` |
| name | string |
| coverageTerms | string |
| startDate / expiryDate | string |
| assetId | string — FK to `Asset` |
| vendorId | string — FK to `Vendor` |
| effectiveFrom | datetime |
| supersededBy | string — self-referential |

Append-and-supersede, same discipline as `Contract`. `:HumanProposed` origin only; no CSV feed.

#### `Permit`
A regulatory instrument the enterprise holds — Consent, Authorization, NOC, Registration, Permit, or License, collapsed into one node type with an `instrumentType` discriminator rather than six node labels.

| Property | Type |
|---|---|
| id | string — `PMT-{decisionId}` |
| name | string |
| instrumentType | string — `consent` \| `authorization` \| `noc` \| `registration` \| `permit` \| `license` |
| authorityId | string — FK to `Authority` |
| facilityId | string — the `Facility` this instrument is scoped to |
| issuedDate / expiryDate | string |
| renewalWindowDays | int |
| effectiveFrom | datetime |
| supersededBy | string — self-referential |

Append-and-supersede, same discipline as `Contract`/`Warranty`. `Asset -[:COVERED_BY_CONSENT]-> Permit` is required, not optional, and many-valued — a single Asset may be covered by more than one Permit. `:HumanProposed` origin only; no CSV feed.

#### `Signal`
A live operational event against an `Asset` — the first node type written entirely outside the batch pipeline.

| Property | Type |
|---|---|
| id | string — caller-supplied |
| name | string — defaults to `id` |
| type | string |
| source | string — defaults to `'UNKNOWN'` |
| timestamp | string |
| payload | string |
| assetId | string — FK to `Asset` |
| raisedBy | string — FK to `Person`, **required** |
| status | string |

No CSV feed — written live by the events sink.

#### `Hazard`
An identified source of potential harm (fire, chemical, electrical, structural). `hazardType` is a discriminator on this one node type, same idiom as `Permit.instrumentType`/`Control.docType`.

| Property | Type |
|---|---|
| id | string — `HAZ-{decisionId}` |
| name | string |
| hazardType | string — `fire` \| `chemical` \| `electrical` \| `structural` |
| description | string |
| facilityId | string — FK to `Facility` |
| assetId | string — optional FK to `Asset` |
| status | string |

`:HumanProposed`-equivalent, Decision-gated (`hazard-proposal`); no CSV feed.

#### `HazardAssessment`
A HIRA (Hazard Identification & Risk Assessment) record — the proactive counterpart to `RCA` (`RCA` only exists after a `Finding`; `HazardAssessment` exists before anything goes wrong).

| Property | Type |
|---|---|
| id | string — `HSA-{decisionId}` |
| name | string |
| hazardId | string — FK to `Hazard` |
| likelihood / severity | int — `1`–`5` |
| score | int — `likelihood × severity`, computed server-side at approval time, never trusted as proposer arithmetic |
| rating | string — `Low` / `Medium` / `High` / `Critical` |
| assessedAt | datetime |
| status | string |

Decision-gated (`hazard-assessment-proposal`); no CSV feed.

#### `EmergencyPlan`
A per-`Facility` fire/evacuation/emergency response plan.

| Property | Type |
|---|---|
| id | string — `EMP-{decisionId}` |
| name | string |
| facilityId | string — FK to `Facility` |
| drillFrequency | string — qualitative cadence vocabulary, same as `Schedule` |
| lastReviewedAt | datetime |
| status | string |

Decision-gated (`emergency-plan-proposal`); no CSV feed. No live Drill-task generator keyed off `drillFrequency` yet.

---

### Intelligence Graph

#### `Finding`
Specific compliance gaps or failures identified during an audit.

| Property | Type |
|---|---|
| id | string |
| name | string |
| severity | string |
| detectedAt | datetime |
| controlId | string — FK to `Control` |
| incidentId | string — FK to `Incident` |
| status | string |

`:AgentProposed` origin additionally possible, created on approval of a `deviation-assessment` Decision — links `-[:AGAINST]-> Control` if the triggering asset had coverage, else `-[:ABOUT]-> Signal` directly (recording the coverage gap honestly rather than fabricating a Control link).

#### `Risk`
Risk assessment derived from a finding, with inherent and residual scores.

| Property | Type |
|---|---|
| id | string |
| name | string |
| inherentRating | string |
| inherentScore | int |
| inherentLikelihood | int |
| inherentConsequence | int |
| residualRating | string |
| residualScore | int |
| findingId | string — FK to `Finding` |
| owner | string |
| status | string |

`:AgentProposed` origin additionally possible (`risk-assessment` Decision); `inherentScore`/`residualScore` always computed deterministically at approval time, never trusted as LLM arithmetic. `residual == inherent` at proposal time (no CAPA has closed yet). Counts toward the risk portfolio rollup immediately on approval — unlike `Control:AgentProposed`, not excluded from the rollup.

#### `RCA`
Root cause analysis linked to a finding.

| Property | Type |
|---|---|
| id | string |
| name | string |
| rootCause | string |
| analysedAt | datetime |
| findingId | string — FK to `Finding` |
| status | string |

#### `Decision`
An agent's recommendation, or a human-proposed change requiring the same ratification gate. Autonomy Level 1 by default — proposes only, never mutates the graph beyond writing this node at reasoning/proposal time.

| Property | Type |
|---|---|
| id | string |
| type | string — `control-recommendation` / `deviation-assessment` / `risk-assessment` / `assurance-package-proposal` / `contract-proposal` / `warranty-proposal` / `permit-proposal` / `blueprint-proposal` / `hazard-proposal` / `hazard-assessment-proposal` / `emergency-plan-proposal` / `report-submission-proposal` / `subject-type-proposal` / `cutover-criterion-proposal` |
| rationale | string |
| agentId | string |
| autonomyLevel | int |
| confidence | float — `0`–`1` |
| status | string — `pending` / `approved` / `rejected` |
| decidedAt | datetime |
| recommendedControlType | string — `control-recommendation` only |
| proposedLikelihood / proposedConsequence | int — `risk-assessment` only |
| proposedRating | string — `risk-assessment` only |
| proposedPosture | string — `assurance-package-proposal` only; computed, not LLM-decided |
| reviewedBy | string — a real `Person.id` |
| reviewedAt | datetime |
| reviewNote | string |
| origin | string — `agent` \| `human` |
| proposedBy | string — human-originated types only |

No CSV feed — recorded live by the agent runtime or by a human-initiated propose endpoint, updated live on resolution.

---

### Assurance Graph

#### `Evidence`
Artifacts collected during an incident/audit that prove compliance activities.

| Property | Type |
|---|---|
| id | string |
| name | string |
| type | string — `audit-artifact` / `lab-report` / `safety-data-sheet` / `drill-report` |
| source | string |
| collectedAt | datetime |
| taskId | string — FK to `Task` |
| status | string |

Each `Evidence` carries a `packageId` FK into its `EvidencePackage`.

#### `EvidencePackage`
A bundle of `Evidence` assembled for a single Incident's audit period — the unit an `Attestation` signs off on.

| Property | Type |
|---|---|
| id | string — `EPKG-{incidentId}` |
| name | string |
| period | string |
| status | string |

`:AgentProposed` origin additionally possible, created on approval of an `assurance-package-proposal` Decision — distinguished by label from the synthetic batch, same id shape (1:1 with Incident, not the proposal event).

#### `Attestation`
A named individual's formal sign-off that an `EvidencePackage` is complete and accurate.

| Property | Type |
|---|---|
| id | string |
| name | string |
| attestedBy | string |
| attestedAt | datetime |
| packageId | string — FK to `EvidencePackage` |
| status | string |

#### `AssuranceStatement`
The auditor-facing posture statement derived from an `Attestation` — what Audit-Ready Export exports. `posture` is **computed**, not asserted — walked live from the real `Incident -[:HAS_FINDING]-> Finding -[:ANALYSED_BY]-> RCA -[:REQUIRES_CAPA]-> CAPA -[:CLOSES]<- Verification` chain: `"Compliant"` only if every reachable CAPA has a Verification, else `"Compliant with open corrective action"`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| scope | string |
| posture | string |
| generatedAt | datetime |
| attestationId | string — FK to `Attestation` |
| status | string |

`origin: 'agent-proposed' | 'synthetic'`, derived from node labels, distinguishes the two sources across the whole Assurance chain.

#### `Audit`
The formal audit engagement an `AssuranceStatement` is prepared for.

| Property | Type |
|---|---|
| id | string |
| name | string |
| type | string |
| period | string |
| auditor | string |
| status | string |

#### `ReportSubmission`
The tenant's actual per-period filing event against a `Report` requirement (Knowledge Graph) — distinct from `Report` itself, the recurring catalog-defined requirement every tenant with that obligation shares.

| Property | Type |
|---|---|
| id | string — `RPTSUB-{decisionId}` |
| reportId | string — FK to `Report` |
| authorityId | string — FK to `Authority`, the filing recipient (can differ from the regulation's own `ISSUED_BY` authority) |
| periodCovered | string |
| submittedAt | datetime |
| acknowledgedAt | datetime — null until the regulator confirms receipt |

Decision-gated creation (`report-submission-proposal`); `acknowledgedAt` is a direct write with no Decision gate — an external fact received from the regulator, not an internal reasoning output to ratify.

---

### Tenant Blueprint Graph

Generic, per-tenant, user-editable metadata replacing a hardcoded CSV shape for structure ingestion. Not to be confused with the Onboarding Graph's `Blueprint` node (unrelated concept, deliberately distinct name), or `Organization` (American spelling, HR org-unit grouping).

#### `TenantBlueprint`
Singleton per tenant database.

| Property | Type |
|---|---|
| id | string — always `default` |
| createdAt | datetime |

#### `Level`
One node per depth in the hierarchy chain (e.g. `Organisation → BusinessUnit → Facility → Building → Floor → Area → Asset`). The Neo4j label written at this depth is derived from `name` (strip non-alphanumerics, PascalCase).

| Property | Type |
|---|---|
| id | string — `LVL-<resolved label>` |
| name | string — drives the resolved label |
| alias | string — display name shown to users; underlying label/identity stays whatever `name` resolves to |
| description | string |
| order | int — 0-based depth, also the `NEXT` chain's traversal order |
| createdAt | datetime |

`Facility` and `Asset` are reserved labels — renaming a Level that resolves to either, away from it, is blocked.

#### `Property`
One or more per `Level`.

| Property | Type |
|---|---|
| id | string |
| name | string |
| ingestKey | string — the literal CSV column header |
| description | string |
| dataType | string — `STRING` \| `NUMBER` \| `DECIMAL` (declarative only — not coerced/validated against yet) |
| defaultValue | string |
| required | boolean |
| createdAt | datetime |

---

### Onboarding Graph (transitional)

Not one of the five permanent domains — a phase rather than a subject-matter graph.

#### `CutoverCriterion`
Per-workflow proof that a transition off legacy is measured, not asserted. Human-proposed only.

| Property | Type |
|---|---|
| id | string — `CUT-{decisionId}` |
| workflowName | string — free text; no real `Workflow` node exists yet to reference |
| criterionDescription | string |
| systemOfRecord | string — `legacy` \| `vyra` |
| agreementRateTarget | float |
| dueBy | datetime |
| status | string — `proving` \| `cutover-complete`. `cutover-overdue` is never stored; derived live at read time (`status = 'proving' AND dueBy < now`) |
| enteredProvingAt | datetime |
| createdAt | datetime |

The one proposing-Decision in this entire schema with no `ABOUT` edge — nothing real to point at, since `Workflow` doesn't exist yet.

#### `Blueprint`
Per-facility proof that the enterprise's org/role/asset mapping is inferred and ratified, not self-asserted. References real, already-live nodes (`Facility`/`Role`/`Asset`), so — unlike `CutoverCriterion` — it carries a real `ABOUT` edge and referential-integrity validation at proposal time. Human-proposed only.

| Property | Type |
|---|---|
| id | string — `BP-{decisionId}` |
| facilityId | string — the one `Facility` this blueprint is scoped to |
| scopeDescription | string |
| status | string — always `'ratified'`; the node only exists once approved, no draft state |
| ratifiedAt | datetime |
| createdAt | datetime |

---

## Relationship Catalog

### Knowledge Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `GOVERNED_BY` | Incident → Regulation | |
| `IMPLEMENTS` | Control → Obligation | One Control → one Obligation today (flat `obligationId` FK on `Control`, embedded-FK ingestion) |
| `FAILED_AGAINST` | Incident → Control | |
| `IN_JURISDICTION` | Regulation → Jurisdiction | |
| `ISSUED_BY` | Regulation → Authority | |
| `OPERATES_IN` | Authority → Jurisdiction | |
| `BELONGS_TO` | Clause → Regulation **or** Clause → Standard | Polymorphic — exactly one parent, never both |
| `DEFINED_BY` | Obligation → Clause | |
| `BELONGS_TO` | Control → ComplianceArea | |
| `BINDS_TO_TYPE` | Obligation → SubjectType | |
| `GOVERNED_BY` | Regulation → ApplicabilityRule | One rule per Regulation |
| `TESTS` | ApplicabilityRule → ApplicabilityAttribute | Many-valued (one rule can test multiple attributes) |

### Execution Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `HAS_TASK` | Incident → Task | |
| `REQUIRES_CAPA` | RCA → CAPA | |
| `ADDRESSES` | CAPA → Finding | |
| `CLOSES` | Verification → CAPA | |
| `IMPLEMENTS` | Task → Control | One Task → one Control today (flat `controlId` FK on Task, embedded-FK ingestion) |
| `APPLIES_TO` | Schedule → Task | |

### Operational Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `OCCURRED_AT` | Incident → Facility | |
| `INVOLVES` | Incident → Asset | |
| `SUPPLIED_BY` | Asset → Vendor | |
| `MANAGED_BY` | Incident → Vendor | |
| `LOCATED_AT` | Asset → Facility | |
| `BELONGS_TO` | Role → Organization | |
| `BELONGS_TO` | BusinessUnit → Organisation / Facility → BusinessUnit / Building → Facility / Floor → Building / Area → Floor / Asset → Area \| Floor \| Building | Tenant Blueprint instance tree — each node belongs to its nearest *present* ancestor; a row may skip a level |
| `IN_COMPLIANCE_AREA` | Asset → ComplianceArea | |
| `WORKS_AT` | Person → Facility | Many-valued — no single "home facility" |
| `HAS_ROLE` | Person → Role | |
| `ESCALATES_TO` | Incident → Role | Carries `{order}` |
| `WITH_VENDOR` | Contract → Vendor | |
| `COORDINATED_BY` | Contract → Role | |
| `COVERS` | Contract → Facility | Many-valued |

### Tenant Blueprint Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `STARTS` | TenantBlueprint → Level | First (shallowest) Level |
| `NEXT` | Level → Level | Strict depth-ordered chain, one path, no branching |
| `HAS_PROPERTY` | Level → Property | One or more per Level |

### Intelligence Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `HAS_FINDING` | Incident → Finding | |
| `AGAINST` | Finding → Control | |
| `RAISED_BY` | Risk → Finding | |
| `ANALYSED_BY` | Finding → RCA | |

### Assurance Graph

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `PRODUCED_BY` | Evidence → Task | |
| `PART_OF` | Evidence → EvidencePackage | |
| `BACKED_BY` | Attestation → EvidencePackage | |
| `DERIVED_FROM` | AssuranceStatement → Attestation | |
| `COVERS` | AssuranceStatement → Regulation | |
| `PREPARED_FOR` | AssuranceStatement → Audit | |

### Runtime & Derived Relationships

Authored at runtime (events sink, agent runtime) or by a derived join, rather than by batch ingest.

| Relationship | From → To | Cardinality notes |
|---|---|---|
| `EMITTED_BY` | Signal → Asset | |
| `RAISED_BY` | Signal → Person | Required at write time |
| `HAS_TASK` | Signal → Task | |
| `COVERED_BY` | Asset → Control | Derived through shared `ComplianceArea`; carries `origin`, `confidence`, `derivedAt` — taxonomy-only inference |
| `ABOUT` | Decision → * | Polymorphic — whatever entity the proposal concerns |
| `RESULTED_IN` | Decision → * | Reverse of `ABOUT`; points to the real node an *approved* Decision's approval created. Written only on approval |
| `REVIEWED_BY` | Decision → Person | Written only when `reviewedBy` resolves to a real Person |
| `IMPLEMENTS` | Control:AgentProposed → Obligation | Same relationship as the catalog-origin `IMPLEMENTS` |
| `AGAINST` / `ABOUT` | Finding:AgentProposed → Control / Signal | `AGAINST` if covered, `ABOUT` the Signal directly if not |
| `RAISED_BY` | Risk:AgentProposed → Finding | |
| `PART_OF` / `BACKED_BY` / `DERIVED_FROM` / `COVERS` / `PREPARED_FOR` | EvidencePackage:AgentProposed / Attestation:AgentProposed / AssuranceStatement:AgentProposed chain | Same five Assurance relationships, writable live |
| `WITH_VENDOR` / `COORDINATED_BY` | Contract:HumanProposed → Vendor / Role | An amendment additionally sets `supersededBy` on the prior Contract |
| `ABOUT` / `COVERS` | Blueprint → Facility / Blueprint → Role / Blueprint → Asset | One `COVERS` edge per validated Role/Asset id |
| `LOCATED_AT` | Hazard → Facility / Asset | Asset edge only written when the proposal named one |
| `ASSESSED_BY` | Hazard → HazardAssessment | |
| `COVERS` | EmergencyPlan → Facility | |
| `FILED_AGAINST` | ReportSubmission → Report | |
| `SUBMITTED_TO` | ReportSubmission → Authority | Can differ from the Regulation's own `ISSUED_BY` authority |
| `COVERS` / `WITH_VENDOR` | Warranty:HumanProposed → Asset / Vendor | A renewal additionally sets `supersededBy` on the prior Warranty |
| `ISSUED_BY` / `COVERS` | Permit:HumanProposed → Authority / Facility | |
| `COVERED_BY_CONSENT` | Asset → Permit:HumanProposed | **Required**, many-valued — an Asset may be covered by more than one Permit. Direction runs from the covered Asset, not from the Permit. A renewal additionally sets `supersededBy` on the prior Permit |
| `OF_TYPE` | Asset → SubjectType | Written only when a real SubjectType was matched; a `"none"` proposal approves to no edge (`RESULTED_IN` the Asset itself instead) |

### Designed, Not Yet Active

Part of the designed model, awaiting the entities they connect — carry no data today.

| Relationship | From → To | Meaning |
|---|---|---|
| `PART_OF` | Task → Workflow, Workflow → Program | Places a task within its workflow, a workflow within its program |
| `WAIVES` | Exception → Obligation | Records a formal exception that waives an obligation |
| `HAS_ASSIGNMENT` | Task → Assignment | Points a Task at the Assignment governing who executes it and at what autonomy level |
| `ASSIGNED_TO` | Assignment → Actor | Resolves to whichever actor — human or agent — the assignment names |
| `ASSIGNED_TO` | Task → Vendor | Vendor-executed compliance work |
| `REQUIRES_FILING` | Obligation → Report | An obligation names the recurring statutory report it must file |
| `VERIFIES` | Task → EmergencyPlan | The recurring Drill task verifying an EmergencyPlan |

---

## Constraints & Indexes

```cypher
CREATE CONSTRAINT inc_id  FOR (n:Incident)      REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT reg_id  FOR (n:Regulation)     REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ctl_id  FOR (n:Control)        REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ast_id  FOR (n:Asset)          REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT fac_id  FOR (n:Facility)       REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT vnd_id  FOR (n:Vendor)         REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT tsk_id  FOR (n:Task)           REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT fnd_id  FOR (n:Finding)        REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT rsk_id  FOR (n:Risk)           REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT rca_id  FOR (n:RCA)            REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT capa_id FOR (n:CAPA)           REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ver_id  FOR (n:Verification)   REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT evd_id  FOR (n:Evidence)       REQUIRE n.id IS UNIQUE;

CREATE INDEX inc_risk    FOR (n:Incident)  ON (n.riskRating);
CREATE INDEX inc_status  FOR (n:Incident)  ON (n.status);
CREATE INDEX fnd_sev     FOR (n:Finding)   ON (n.severity);
CREATE INDEX fnd_status  FOR (n:Finding)   ON (n.status);
CREATE INDEX rsk_score   FOR (n:Risk)      ON (n.residualScore);
CREATE INDEX capa_status FOR (n:CAPA)      ON (n.status);
CREATE INDEX ast_fac     FOR (n:Asset)     ON (n.facilityId);
```

Plus a multi-label full-text index, `catalog_search`, covering `[name, text, description, tags]` across `Regulation`, `Clause`, `Obligation`, `Control`, `Report`.

---

## Proposed Extension — Cross-Source Obligation Correlation & Evidence-First Capture

**Not yet built — a proposal, same discipline as `applicability.md`.** Every relationship/property name below is a draft; validate against `/graph-spine` before implementation. No new node types are introduced anywhere in this section — the fix is cardinality and a few new properties/edges on nodes that already exist.

### 1. Why the current shape isn't enough

| # | Finding | Evidence |
|---|---|---|
| 1 | `Control -[:IMPLEMENTS]-> Obligation` is 1:1 at the ingestion level, not many-valued | `Control.obligationId` is a singular flat FK; the embedded-FK CSV compiler (one column, one target per row) cannot produce one Control implementing two Obligations from different authority boards |
| 2 | `Task -[:IMPLEMENTS]-> Control` is also singular — correctly so, but it means the whole chain's only fan-out point is Control→Obligation | `Task.controlId`: "one Task template implements exactly one Control" |
| 3 | Nothing detects that two Obligations from different sources are the same real-world requirement | Catalog ingestion is strictly per-authority-board (`catalog-sync.ts --authority`); CPCB's "emission test and log" and ISO's "same emission test" would ingest as two independent Controls today, never one shared Control |
| 4 | Obligation frequency/limit live only in free text | e.g. `"Stack emissions within limits [Monthly]"` is a string — there's no typed field a conflict rule can compare against ISO's `[Annual]` counterpart |
| 5 | Coverage computation doesn't fan out | `COVERED_BY` is a taxonomy-confidence inference (0.6), not "this Task's evidence satisfies that Obligation" — nothing walks Task→Control→*every* Obligation a shared Control implements |
| 6 | Evidence requires a pre-existing Task row | `Evidence.taskId` is required and singular — ad hoc or retroactively-collected evidence (a log uploaded outside any specific scheduled cycle) has no attachment point |
| 7 | AMC/Insurance obligations have no path into any of this | `Contract`/`Warranty` have no link to `Control` at all today |

**Worked example (the running case this proposal is built against):** Boiler, CPCB + ISO. CPCB: *"O1: Stack emissions within limits [Monthly] — C: Emission test + log."* ISO: *"O1: Env. aspects evaluated [Annual] — C: Aspect register + same emission test."* These are correctly two `Obligation` nodes (one per issuing source — that part of the model is right and doesn't change) that should share one `Control` and be fulfilled by one `Task`'s evidence, not two independent Control/Task pairs.

### 2. The model — two correlation tiers, not one

Obligations correlate for two structurally different reasons, and Vyra already has a precedent for treating them differently:

| Tier | Sources | Who decides | Mechanism precedent |
|---|---|---|---|
| **Central** | Regulation ↔ Standard (e.g. CPCB ↔ ISO) — a sector-level fact, true for every tenant | Vyra Central catalog admin, LLM-assisted draft, no Decision gate | Same as `SubjectType`'s admin registry and `ApplicabilityRule`'s "ratified centrally" treatment — one actor, nothing to check against |
| **Tenant** | Contract/Warranty (AMC, Insurance) — tenant-specific contract terms, can't be centrally pre-curated | Tenant-scoped agent proposes, human approves | Same Decision-gate shape as every other tenant-side proposal (`subject-type-proposal`, `permit-proposal`, …) |

### 3. Schema (proposed)

**`Obligation` — new properties**

| Property | Type | Purpose |
|---|---|---|
| frequencyUnit / frequencyInterval | string | Structured cadence, split from free text — same shape as `Report.cadenceUnit`/`cadenceInterval` |
| limitValue / limitUnit / limitComparator | float / string / string (`<=`\|`>=`\|`=`) | Structured numeric limit, where one exists; blank for non-numeric obligations (e.g. "hold valid CTO") |

**`IMPLEMENTS`: Control → Obligation — generalized to many-valued.** Catalog-time correlations (central tier) seed via the `edges/` subfolder many-valued mechanism already proven for `ApplicabilityRule -[:TESTS]-> ApplicabilityAttribute` — no new ingestion pattern, reuse of an existing one. Tenant-time correlations (tenant tier) write the additional edge live, on `obligation-correlation-proposal` Decision approval, same `MERGE` shape every other approval branch uses.

**`IMPOSED_BY`: Obligation:Enterprise → Permit — generalized target to `Permit | Contract | Warranty`.** Two new `Obligation:Enterprise.origin` values, `amc-condition` and `insurance-condition`, alongside the existing `consent-condition`. `-[:REFINES]-> Obligation:Catalog` (already designed, applicability.md §3) is reused unchanged — present when the AMC/insurance clause tightens a statutory duty already on the books, absent when it's a pure vendor SLA with no regulatory counterpart. This is how AMC/Insurance obligations enter the same correlation mechanism as Regulation/Standard-sourced ones, without `Control` ever gaining a direct edge to `Contract`.

**`tags` extended, not a new "Framework" node.** `Regulation`/`Clause`/`Obligation`/`Control`/`Report` already carry `tags: string[]` (`graph.md`'s existing mechanism — *"the authority/board name is one of these tag values, not a separate structural label"*). Extend population to Standard-sourced rows (`['ISO', ...]`) and to the new `Obligation:Enterprise` nodes (`['AMC']` / `['Insurance']`, set from `Contract.serviceType`/`Warranty.coverageTerms` at proposal time). "CPCB 2/3", "ISO 1/2" roll-ups become a Cypher aggregation grouped by tag value — no traversal through a dedicated node.

**`SUPPORTS`: Evidence → Control — new, optional.** Alongside the existing `PRODUCED_BY: Evidence → Task`. Lets evidence attach directly to a Control when no Task instance owns it — the ad hoc/retroactive upload case. Both edges feed the same rollup (§5).

**New Decision type — tenant tier only:** `obligation-correlation-proposal`. Proposes that a tenant's `Obligation:Enterprise` (AMC/insurance condition) shares its Control with an existing catalog Obligation already bound to the same `SubjectType`. Approval writes the additional `IMPLEMENTS` edge. Central-tier correlation (CPCB↔ISO) is **not** Decision-gated — admin-curated catalog data, same as `SubjectType`.

### 4. Conflict resolution

A Specification (per `domain.md`'s toolkit), evaluated whenever two Obligations come to share a Control:

- **Frequency** — stricter (shorter interval) wins: CPCB `[Monthly]` + ISO `[Annual]` → effective cadence `Monthly`, driving the shared `Task`'s real `Schedule`.
- **Limit** — stricter bound wins, per each side's `limitComparator`.
- **Neither side has structured params yet, or they actively contradict** — flagged `needs-ratification`, never silently merged. Surfaced to the central admin (catalog tier) or the tenant Decision approval (tenant tier) — never auto-resolved, same asymmetric-autonomy discipline `applicability.md` §5/D3 already applies elsewhere in this schema.

### 5. Coverage/evidence rollup

`getCoverageScore()` and any Obligation-fulfillment check must walk the **full** many-valued `IMPLEMENTS` fan-out from a Control, not stop at the first Obligation found. This is one rollup serving both directions: *"missing control → every linked Obligation becomes Partial/Non-compliant"* and its inverse, *"Task completion + Evidence (via `PRODUCED_BY` or the new `SUPPORTS`) → every linked Obligation is satisfied."* In the worked example: one `Task` implementing the shared emission-test `Control`, closed with one `Evidence` node, marks **both** the CPCB and ISO obligations satisfied — not two independent checks.

### 6. Agent capability

Extends `applicability-intelligence`'s existing job list (`applicability.md` §4) rather than introducing a new agent family:

| Job | Tier | When |
|---|---|---|
| Draft candidate correlations across Regulation/Standard Obligations bound to the same `SubjectType` | Central | Catalog time, at Vyra Central, admin confirms |
| Extract Contract/Warranty conditions → candidate correlation against an existing catalog Obligation | Tenant | On Contract/Warranty proposal, same extraction idiom already designed for consent PDFs (`applicability.md` §4) |

### 7. Sequencing

| Step | Scope | Depends on |
|---|---|---|
| 1 | `Obligation.frequencyUnit/Interval`, `limitValue/Unit/Comparator` | — |
| 2 | Many-valued `IMPLEMENTS: Control → Obligation` (ingestion `edges/` + live-write on approval) | — |
| 3 | Central-tier correlation drafting + admin-curated seed (CPCB ↔ ISO) | 2 |
| 4 | Tenant-tier `obligation-correlation-proposal` (`IMPOSED_BY` generalization, new `Obligation:Enterprise` origins) | 2 |
| 5 | `tags` extended to Standard- and Enterprise-origin rows | — |
| 6 | Coverage/evidence rollup walks the full fan-out | 2, populated by 3/4 |
| 7 | `Evidence -[:SUPPORTS]-> Control` | — |

### 8. Still open

- Exact numeric thresholds for `limitValue` on CPCB obligations are themselves not yet sourced (same open item `applicability.md` §3 already flags for `ApplicabilityRule`'s `op`/`value`) — conflict resolution degrades to `needs-ratification` until real numbers exist.
- ISO/ESG are not yet ingested as live catalog data (`graph.md`'s `Standard` node has 10 seeded rows including ISO 45001/14001, but no obligations/controls board is loaded today) — this proposal is schema-ready for them, not data-ready.
- Whether central-tier correlation needs its own lightweight review step beyond single-admin curation (unlike `SubjectType`, a wrong correlation silently merges two obligations' fulfillment, which is a sharper failure mode than a wrong classification) is not decided.

### References

- Motivating conversation: the Boiler/CPCB/ISO worked example and the "Does this model fit it?" gap analysis against `.design/examples/` and the master-document matrix it was drawn from.
- `applicability.md` — `SubjectType`, `Permit`, `REFINES`, `ApplicabilityRule`'s central-vs-tenant precedent, D3's asymmetric-autonomy discipline.
- `graph.md` — `tags`/`catalog_search` mechanism, the `edges/` subfolder many-valued ingestion pattern, `Report.cadenceUnit`/`cadenceInterval` precedent.
- `domain.md` — Specification toolkit entry.
