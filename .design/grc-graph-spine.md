# GRC Graph Spine — Catalog / Tenant Birds-Eye View

A quick-reference subgraph view of the Catalog and Tenant structure, for reviewing shape at a glance. Not a replacement for `graph.md` (the full schema ground truth) — this is a condensed read of it, scoped to two slices: the shared Catalog and a single tenant's own structure, plus the bridge between them.

There is no `Tenant` **node** in the schema — each tenant is its own Neo4j database, and inside it, nodes are labeled `:Catalog` (centrally synced, shared) or `:Enterprise` (that tenant's own data). "Tenant" = the database boundary, not a graph entity. So the sections below are: **Catalog** (shared knowledge spine), **Tenant** (that database's own structure/org), and **Tenant↔Obligation** (the bridge edges that join the two).

```
Sub-graph: Catalog  (:Catalog label — synced from one central source, identical across tenants)

(Regulation)-[:ISSUED_BY]->(Authority)                    // N:1
(Regulation)-[:IN_JURISDICTION]->(Jurisdiction)            // N:1
(Authority)-[:OPERATES_IN]->(Jurisdiction)                 // N:1
(Regulation)-[:GOVERNED_BY]->(ApplicabilityRule)           // 1:1
(ApplicabilityRule)-[:TESTS]->(ApplicabilityAttribute)     // 1:N
(Clause)-[:BELONGS_TO]->(Regulation | Standard)            // N:1  (polymorphic, XOR target)
(Obligation)-[:DEFINED_BY]->(Clause)                       // 1:1
(Obligation)-[:BINDS_TO_TYPE]->(SubjectType)               // N:1
(Control)-[:IMPLEMENTS]->(Obligation)                      // N:1
(Control)-[:BELONGS_TO]->(ComplianceArea)                  // N:1
(Control)-[:REQUIRES_ACTIVITY]->(Activity)                 // N:1  (cross-framework reuse point)
(Task)-[:IMPLEMENTS]->(Control)                            // N:1  (catalog-seeded recurring task)
(Task)-[:INSTANCE_OF]->(Activity)                          // 1:1
(Schedule)-[:APPLIES_TO]->(Task)                           // 1:1  (50 of 60 catalog tasks)
(Obligation)-[:REQUIRES_FILING]->(Report)                  // N:1  (designed, not yet active)


Sub-graph: Tenant  (:Enterprise label — each tenant's own org/physical structure)

(TenantBlueprint)-[:STARTS]->(Level)                       // 1:1
(Level)-[:NEXT]->(Level)                                   // 1:1  (strict depth chain, no branching)
(Level)-[:HAS_PROPERTY]->(Property)                         // 1:N

-- instance tree, shaped by the blueprint chain above --
(BusinessUnit)-[:BELONGS_TO]->(Organisation)                // N:1
(Facility)-[:BELONGS_TO]->(BusinessUnit)                    // N:1
(Building)-[:BELONGS_TO]->(Facility)                        // N:1
(Floor)-[:BELONGS_TO]->(Building)                            // N:1
(Area)-[:BELONGS_TO]->(Floor)                                // N:1
(Asset)-[:BELONGS_TO]->(Area | Floor | Building)             // N:1  (nearest present ancestor)
(Asset)-[:LOCATED_AT]->(Facility)                            // N:1
(Asset)-[:SUPPLIED_BY]->(Vendor)                             // N:1

-- HR/org side (separate from the blueprint tree — American-spelled Organization) --
(Role)-[:BELONGS_TO]->(Organization)                         // N:1
(Person)-[:HAS_ROLE]->(Role)                                 // N:1
(Person)-[:WORKS_AT]->(Facility)                             // N:N


Tenant-Obligation:  (the bridge — how a tenant's own data resolves against the shared catalog)

(Asset)-[:OF_TYPE]->(SubjectType)                            // N:1  (tenant classification, agent-proposed)
(Obligation)-[:BINDS_TO_TYPE]->(SubjectType)                 // N:1  (catalog side — same SubjectType, replicated per-tenant DB)
(Asset)-[:IN_COMPLIANCE_AREA]->(ComplianceArea)              // N:1
(Control)-[:BELONGS_TO]->(ComplianceArea)                    // N:1  (join point)
(Asset)-[:COVERED_BY]->(Control)                             // N:N  (derived/inferred, origin:'inferred')
(Task)-[:IMPLEMENTS]->(Control)                              // N:1
(Evidence)-[:PRODUCED_BY]->(Task)                             // N:1

Full read-time walk (GET /onboarding/compliance-landscape):
Facility <-[:LOCATED_AT]- Asset -[:OF_TYPE]-> SubjectType <-[:BINDS_TO_TYPE]- Obligation
  <-[:IMPLEMENTS]- Control -[:REQUIRES_ACTIVITY]-> Activity
Task -[:IMPLEMENTS]-> Control <-[:PRODUCED_BY]- Evidence
```

## Notes worth keeping in mind when reviewing this

- `SubjectType` is the only node type that's truly shared infrastructure sitting at the seam — it's `:Catalog` but **replicated into every tenant's own database** (not centrally queried), because Neo4j can only join within one database.
- `COVERED_BY` (Asset→Control) is the one edge in the bridge that's *derived*, not ingested — written by a backfill script via shared `ComplianceArea`, carrying `origin:'inferred'`/`confidence:0.6`, not a validated per-asset review.
- `General`-category `SubjectType` rows deliberately resolve to no tenant node — they're descriptive catalog vocabulary only, never a valid `OF_TYPE` target.

---

*Source: condensed from `.design/graph.md` (Appendix A/B) — if the two disagree, trust `graph.md` as the full ground truth and treat this doc as stale.*
