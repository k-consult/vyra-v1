# Vyra Graph Spine

**The compliance digital twin — Vyra's canonical graph model.** This is the **technical reference**: the single source of truth for *what* Vyra stores, *how* the five compliance domains connect, and *how far* each part is actually built. Every schema, Cypher, and agent-design decision aligns to this document.

> **Read `foundation.md` first.** That is the capability specification — what Vyra is, the 7-layer operating model, the value case, and the guarantees the design must satisfy. This document deliberately does not restate them; it says what the graph has to look like for them to hold. `architecture.md` is the companion reference for the software layers built *around* this graph. Full reading order: `.design/README.md`.

### Who should read this

- **Graph modelers / architects** — **Parts I–III**: the domain model, how the graph is populated, and what's live today vs. declared-but-not-yet-built.
- **Graph / Node.js developers** — **Part IV** and the **Appendices** (node catalog, relationship catalog, feeds, constraints) are your working reference.
- **Agent designers** — **Part II** for which domain owns what, **Part IV** for traversal, **Appendix B** for the relationship vocabulary an agent is allowed to write.

### How to read

| | | |
|---|---|---|
| **Part I** | Orientation | The five domains, their anchor nodes, and the operating loop at node granularity. |
| **Part II** | The conceptual model | How the domains overlap and map to the operating model — in diagrams. |
| **Part III** | How the graph is populated | Data sources, reference-vs-enterprise data, and what's live vs. declared-but-not-yet-built. |
| **Part IV** | Working with the graph | Query and traversal patterns. |
| **Appendices A–F** | Reference | Every node, every relationship, feeds, constraints, lineage, and document history. |

---

## Contents

- [Part I · Orientation — The Domains and the Loop](#part-i--orientation--the-domains-and-the-loop)
  - [1.1 The Compliance Digital Twin](#11-the-compliance-digital-twin)
  - [1.2 The Operating Loop](#12-the-operating-loop)
- [Part II · The Conceptual Model](#part-ii--the-conceptual-model)
  - [2.1 Domain Overlap & Bridge Nodes](#21-domain-overlap--bridge-nodes)
  - [2.2 The Layered Graph Model](#22-the-layered-graph-model)
  - [2.3 Mapping to the 7-Layer Operating Model](#23-mapping-to-the-7-layer-operating-model)
- [Part III · Data Flow & Ownership](#part-iii--data-flow--ownership)
  - [3.1 What Feeds the Twin](#31-what-feeds-the-twin)
  - [3.2 Global Catalog vs. Enterprise Catalog](#32-global-catalog-vs-enterprise-catalog)
  - [3.3 Ownership & Propagation](#33-ownership--propagation)
- [Part IV · Working with the Graph](#part-iv--working-with-the-graph)
- [Appendix A · Node Catalog](#appendix-a--node-catalog)
- [Appendix B · Relationship Catalog](#appendix-b--relationship-catalog)
- [Appendix C · CSV Feed Files](#appendix-c--csv-feed-files)
- [Appendix D · Neo4j Constraints & Indexes](#appendix-d--neo4j-constraints--indexes)
- [Appendix E · Data Lineage](#appendix-e--data-lineage)
- [Appendix F · Document History](#appendix-f--document-history)

---

# Part I · Orientation — The Domains and the Loop

## 1.1 The Compliance Digital Twin

Vyra models an organization's compliance posture as a **continuously evolving property graph** across five interconnected domains. (*Why* it must work this way is `foundation.md`'s argument; this section fixes the *shape*.) Every compliance event — a regulation change, an incident, a failed control, an audit finding — is a node, and the relationships between them enable full **forward and reverse traceability**: from any regulation down to the evidence that proves it, and from any finding back to the regulation it implicates.

Each domain answers one question and has one **anchor node** — the node type a traversal in that domain normally starts from:

| Domain | Question it answers | Anchor node |
|---|---|---|
| **Knowledge** | What must be done? | `Regulation` |
| **Operational** | What is happening? | `Incident` |
| **Intelligence** | What do we understand? | `Finding` |
| **Execution** | What are we doing? | `Task` |
| **Assurance** | What can we prove? | `Evidence` |

## 1.2 The Operating Loop

`foundation.md` states this loop at concept granularity (Regulations → … → Trust). Here it is at **node granularity** — the actual labels a traversal passes through. Read left to right, the domains form a single compliance loop. A regulation becomes an obligation; the obligation becomes a control; the control is exercised against a real asset; the asset throws a signal or an incident; the incident yields a finding; the finding drives risk scoring and a corrective action; and the closed-out action produces the evidence that proves compliance:

```
Regulation → Clause → Obligation → Control → Asset → Signal/Incident → Finding → Risk → CAPA → Verification → Assurance
```

This loop is the through-line for everything that follows: **Part II** draws it as diagrams, **Part III** shows which links are live today, and **Part IV** shows how to traverse it.

---

# Part II · The Conceptual Model

Three views of the same five domains: how they **overlap**, how they map to the **live schema**, and how they map to Vyra's **7-layer operating model**.

## 2.1 Domain Overlap & Bridge Nodes

Five domains. Nodes at domain boundaries belong to both neighbours — that is the overlap.

```mermaid
graph TB
    classDef domain  fill:#f0f4ff,stroke:#4a6fa5,stroke-width:2px,rx:12,ry:12
    classDef bridge  fill:#fff8e1,stroke:#f59e0b,stroke-width:2px,font-weight:bold
    classDef central fill:#fce4ec,stroke:#e53935,stroke-width:2px,font-weight:bold

    subgraph KG["📘  Knowledge"]
        K1[Regulation]
        K2[Obligation]
        K3[Policy · Standard]
    end

    subgraph EG["⚙️  Execution"]
        E1[Program · Workflow]
        E2[Task]
        E3[Verification]
    end

    subgraph OG["🏭  Operational"]
        O1[Facility · Vendor]
        O2[Asset]
        O3[Signal · Event]
    end

    subgraph IG["🔍  Intelligence"]
        I1[Risk]
        I2[RCA]
        I3[Decision]
    end

    subgraph AG["✅  Assurance"]
        A1[EvidencePackage]
        A2[Attestation]
        A3[AssuranceStatement]
    end

    %% ── Bridge nodes at domain intersections ──────────────────────────────
    CTL(["Control\n⟵ Knowledge ∩ Operational"]):::bridge
    INC(["Incident\n⟵ Operational ∩ Intelligence"]):::bridge
    FND(["Finding\n⟵ Intelligence ∩ Execution"]):::bridge
    CAPA(["CAPA\n⟵ Execution ∩ Intelligence"]):::bridge
    EVD(["Evidence\n⟵ Execution ∩ Assurance"]):::bridge

    %% ── Compliance loop (clockwise) ───────────────────────────────────────
    K2 -->|"IMPLEMENTED_BY"| CTL
    CTL -->|"APPLIES_TO"| O2
    O2 -->|"GENERATES"| O3
    O3 -->|"becomes"| INC
    INC -->|"HAS_FINDING"| FND
    FND -->|"RESULTS_IN"| I1
    FND -->|"REQUIRES_CAPA"| CAPA
    CAPA -->|"closed by"| E3
    E2 -->|"PRODUCES"| EVD
    EVD -->|"SUPPORTS"| A1
    A2 -->|"COVERS"| K2

    %% ── Cross-domain shortcuts ────────────────────────────────────────────
    CTL -.->|"gap detected"| FND
    I1 -.->|"risk informs"| A3
```

**Reading the diagram:**
- **Subgraphs** = the five graph domains — each owns its core entities.
- **Yellow nodes** = bridge entities that sit at the boundary of two domains.
- **Solid arrows** = the primary compliance loop (clockwise: Knowledge → Operational → Intelligence → Execution → Assurance → Knowledge). *These labels are conceptual — for the exact live relationship names, see the Layered Graph Model below or Appendix B.*
- **Dashed arrows** = cross-domain shortcuts (control gaps surface directly in Intelligence; risk posture feeds Assurance).

## 2.2 The Layered Graph Model

The same five domains as horizontal layers, read top-to-bottom along the operating loop (Knowledge → Operational → Intelligence → Execution → Assurance). Unlike the overlap diagram above — which sketches the conceptual clockwise loop — this view uses the **actual canonical relationship names and directions** from Appendix B (Relationship Catalog), so it doubles as a schema map. Dashed edges + grey nodes are part of the designed model but not yet carrying data.

```mermaid
graph TB
    classDef know   fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b,stroke-width:1.5px;
    classDef oper   fill:#ecfeff,stroke:#0891b2,color:#083344,stroke-width:1.5px;
    classDef intel  fill:#fef2f2,stroke:#dc2626,color:#450a0a,stroke-width:1.5px;
    classDef exec   fill:#fefce8,stroke:#ca8a04,color:#422006,stroke-width:1.5px;
    classDef assure fill:#f0fdf4,stroke:#16a34a,color:#052e16,stroke-width:1.5px;

    subgraph KNOW["📘 KNOWLEDGE · what must be done?"]
        AUTH[Authority]:::know
        REG[Regulation]:::know
        STD[Standard]:::know
        CLA[Clause]:::know
        REQ[Obligation]:::know
        CTL[Control]:::know
        CA[ComplianceArea]:::know
    end

    subgraph OPER["🏭 OPERATIONAL · what is happening?"]
        FAC[Facility]:::oper
        AST[Asset]:::oper
        VEN[Vendor]:::oper
        SIG[Signal]:::oper
        INC[Incident]:::oper
    end

    subgraph INTEL["🔍 INTELLIGENCE · what do we understand?"]
        FND[Finding]:::intel
        RSK[Risk]:::intel
        RCA[RCA]:::intel
        DEC[Decision]:::intel
    end

    subgraph EXEC["⚙️ EXECUTION · what are we doing?"]
        SCH[Schedule]:::exec
        TSK[Task]:::exec
        CAPA[CAPA]:::exec
        VER[Verification]:::exec
    end

    subgraph ASSURE["✅ ASSURANCE · what can we prove?"]
        EVD[Evidence]:::assure
        EPKG[EvidencePackage]:::assure
        ATT[Attestation]:::assure
        ASM[AssuranceStatement]:::assure
        AUD[Audit]:::assure
    end

    %% Knowledge internal spine
    REG -->|ISSUED_BY| AUTH
    CLA -->|BELONGS_TO| REG
    CLA -->|BELONGS_TO| STD
    REQ -->|DEFINED_BY| CLA
    CTL -->|IMPLEMENTS| REQ
    CTL -->|BELONGS_TO| CA

    %% Operational -> Knowledge
    AST -->|COVERED_BY| CTL
    AST -->|IN_COMPLIANCE_AREA| CA
    AST -->|LOCATED_AT| FAC
    AST -->|SUPPLIED_BY| VEN
    SIG -->|EMITTED_BY| AST
    INC -->|INVOLVES| AST
    INC -->|GOVERNED_BY| REG
    INC -->|FAILED_AGAINST| CTL

    %% Operational -> Intelligence
    INC -->|HAS_FINDING| FND
    FND -->|AGAINST| CTL
    RSK -->|RAISED_BY| FND
    FND -->|ANALYSED_BY| RCA
    DEC -->|ABOUT · polymorphic| REQ

    %% Intelligence -> Execution
    RCA -->|REQUIRES_CAPA| CAPA
    CAPA -->|ADDRESSES| FND
    VER -->|CLOSES| CAPA
    INC -->|HAS_TASK| TSK
    SIG -->|HAS_TASK| TSK
    SCH -->|APPLIES_TO| TSK
    TSK -->|IMPLEMENTS| CTL

    %% Execution -> Assurance
    EVD -->|PRODUCED_BY| TSK
    EVD -->|PART_OF| EPKG
    ATT -->|BACKED_BY| EPKG
    ASM -->|DERIVED_FROM| ATT
    ASM -->|COVERS| REG
    ASM -->|PREPARED_FOR| AUD
```

**Reading the diagram:**
- **Five bands** = the five graph domains, stacked in operating-loop order.
- **Solid arrows** = relationships that are live today (all names/directions match Appendix B, including its runtime & derived relationships). The Assurance chain (`EvidencePackage`/`Attestation`/`AssuranceStatement`/`Audit`) is live as of Phase 4b but carries **synthetic, script-generated seed data**, not a real audit-trail source — see Appendix A.
- `Decision -->|ABOUT| Obligation` is drawn to `Obligation` as the representative target, but `ABOUT` is polymorphic (`Decision → *`, whatever `sourceId` resolves to).

## 2.3 Mapping to the 7-Layer Operating Model

The five graph domains and `foundation.md`'s 7-layer operating model are **orthogonal views, not a 1:1 mapping**. The 7 layers are persona/job tiers (who does the work); the 5 domains are the graph substrate itself. **Layer 4 (the Knowledge Graph Spine) *is* the whole graph — all five domains** — sitting at the center as every other layer's shared memory. The surrounding six layers each read/write a slice of it, and one domain can serve multiple layers (Intelligence backs both L5 and L7).

```mermaid
graph LR
    classDef layer  fill:#faf5ff,stroke:#7c3aed,color:#3b0764,stroke-width:1.5px;
    classDef spine  fill:#ede9fe,stroke:#6d28d9,color:#3b0764,stroke-width:2px;
    classDef know   fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
    classDef oper   fill:#ecfeff,stroke:#0891b2,color:#083344;
    classDef intel  fill:#fef2f2,stroke:#dc2626,color:#450a0a;
    classDef exec   fill:#fefce8,stroke:#ca8a04,color:#422006;
    classDef assure fill:#f0fdf4,stroke:#16a34a,color:#052e16;

    subgraph JTBD["7-LAYER OPERATING MODEL · persona / job tiers"]
        direction TB
        L1["L1 · Knowledge"]:::layer
        L2["L2 · Interpret"]:::layer
        L3["L3 · Planning"]:::layer
        L4["L4 · Graph Spine"]:::spine
        L5["L5 · Oversight"]:::layer
        L6["L6 · Assurance"]:::layer
        L7["L7 · Risk"]:::layer
    end

    subgraph DOM["5 GRAPH DOMAINS · the substrate"]
        direction TB
        DK["Knowledge"]:::know
        DO["Operational"]:::oper
        DI["Intelligence"]:::intel
        DE["Execution"]:::exec
        DA["Assurance"]:::assure
    end

    L1 --> DK
    L2 --> DK
    L2 --> DO
    L3 --> DE
    L3 -.->|enterprise ctx| DO
    L5 --> DO
    L5 --> DI
    L6 --> DA
    L7 --> DI

    L4 ==> DK
    L4 ==> DO
    L4 ==> DI
    L4 ==> DE
    L4 ==> DA
```

**Reading the diagram:**
- **Solid arrows** = the layer's primary read/write slice of the graph.
- **Thick arrows (L4)** = the Graph Spine spans *all five* domains — it is the graph, every other layer's shared memory.
- **Dashed arrow** = secondary reach (L3 Planning also pulls enterprise context — `Organization`/`Role`/`Facility` — from Operational).
- Note the many-to-many: L2 and L5 each touch two domains, and Operational + Intelligence are each read by multiple layers — this is why the mapping is *not* 1:1.

| JTBD Layer (`foundation.md`) | Graph domain(s) it reads/writes | Anchoring nodes / path |
|---|---|---|
| **L1 Knowledge** | Knowledge | `Regulation`/`Standard`/`Clause`/`Obligation`/`Control` |
| **L2 Interpret** | Knowledge ∩ Operational | applicability chain: `Asset -[:COVERED_BY]-> Control -[:IMPLEMENTS]-> Obligation` |
| **L3 Planning** | Execution (+ enterprise context) | `Schedule -[:APPLIES_TO]-> Task -[:IMPLEMENTS]-> Control`; `Organization`/`Role`/`Facility` |
| **L4 Graph Spine** | **all five** | the graph itself — this document; "Review" = the Autonomy Level 1 approval gate |
| **L5 Oversight** | Operational → Intelligence | `Signal`/`Incident` feeding `Finding` (`HAS_FINDING`) |
| **L6 Assurance** | Assurance | `Evidence`/`EvidencePackage`/`Attestation`/`AssuranceStatement`/`Audit` all live; the latter four are synthetic seed data (Phase 4b), not a real audit-trail source |
| **L7 Risk** | Intelligence | `Risk -[:RAISED_BY]-> Finding`, `RCA`, `Decision` |

---

# Part III · Data Flow & Ownership

The twin is not a static picture — it is continuously fed and kept current. This part explains, without implementation detail, **what** kinds of information flow into the graph, **how** the shared global catalog and each enterprise's own data coexist, and **who** owns each part and propagates change. For the concrete entities behind every idea here, see Appendix A.

## 3.1 What Feeds the Twin

Four kinds of information populate the digital twin, each carried in by its own service:

- **Compliance catalog** — the regulatory library: the authorities that issue rules, the regulations and standards they publish, the obligations those break down into, and the controls that satisfy them. A **catalog ingester** brings this in and refreshes it as regulation changes.
- **Enterprise context** — the organization itself: its business units and roles, its sites and facilities, and the equipment and assets that compliance attaches to. An **enterprise sync** service maps this in.
- **Incident history** — real audit and incident records that seed the operational and intelligence picture: what was inspected, what failed, what was found, and how it was resolved.
- **Live operational events** — signals arriving continuously from the floor. An **events sink** ingests each one and derives the follow-up work it implies.

The **application layer** (these services and agents) sits on top and writes into the **connected graph** underneath — one graph per enterprise:

```mermaid
graph TB
    classDef src    fill:#f5f5f4,stroke:#78716c,color:#292524;
    classDef svc    fill:#faf5ff,stroke:#7c3aed,color:#3b0764,stroke-width:1.5px;
    classDef know   fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
    classDef oper   fill:#ecfeff,stroke:#0891b2,color:#083344;
    classDef intel  fill:#fef2f2,stroke:#dc2626,color:#450a0a;
    classDef exec   fill:#fefce8,stroke:#ca8a04,color:#422006;
    classDef assure fill:#f0fdf4,stroke:#16a34a,color:#052e16;

    subgraph SRC["SOURCES"]
        direction LR
        S1[Regulators /<br/>global catalog]:::src
        S2[Enterprise records]:::src
        S3[Floor / IoT signals]:::src
    end

    subgraph APP["APPLICATION LAYER · services and agents"]
        direction LR
        SVC1[Catalog ingester]:::svc
        SVC2[Enterprise sync]:::svc
        SVC3[Events sink]:::svc
        SVC4[Agent runtime]:::svc
    end

    subgraph GRAPH["CONNECTED GRAPH · one per enterprise"]
        direction LR
        GK[📘 Knowledge]:::know
        GO[🏭 Operational]:::oper
        GI[🔍 Intelligence]:::intel
        GE[⚙️ Execution]:::exec
        GA[✅ Assurance]:::assure
    end

    S1 --> SVC1
    S2 --> SVC2
    S3 --> SVC3

    SVC1 --> GK
    SVC2 --> GO
    SVC3 --> GO
    SVC3 --> GE
    SVC4 --> GI

    GK -.- GO -.- GI -.- GE -.- GA
```

**Reading the diagram:** top-to-bottom = sources → the services that ingest them → the sub-graph each writes into. The dotted line across the bottom is the **connected graph** itself — the sub-graphs are joined by relationships, which is what carries a change in one across to the others (§3.3).

*(For the exact entities and attributes behind each of these, see [Appendix A · Node Catalog](#appendix-a--node-catalog).)*

## 3.2 Global Catalog vs. Enterprise Catalog

Two catalogs coexist in every deployment:

- The **global compliance catalog** — centrally maintained by Vyra, identical for every customer: the authoritative, versioned library of regulations, standards, obligations, and reusable controls. When a regulator publishes a revision, the global catalog changes once, centrally.
- Each tenant's **enterprise catalog** — that organization's own context and history: its structure, sites, assets, incidents, and the compliance work it has performed.

Both live in the **same enterprise graph**, told apart structurally by a **label** — global-catalog entities carry `:Catalog`, enterprise entities carry `:Enterprise`. Because the distinction is a label rather than a hidden attribute, any question can scope cleanly to one or the other, and the *same kind of thing* — a regulation, a control — can exist in both a shared and an enterprise-specific form without clashing.

Keeping the two in step is the job of **intermediary sync services**: they propagate the central global catalog down into each enterprise graph on a cadence, so every tenant reasons against current regulation while its own enterprise data stays untouched. Vyra runs **one graph per enterprise**, not a shared multi-tenant graph — the global catalog is *synced into* each, never queried across a boundary.

```mermaid
graph TB
    classDef central fill:#ede9fe,stroke:#6d28d9,color:#3b0764,stroke-width:2px;
    classDef sync    fill:#fff7ed,stroke:#ea580c,color:#7c2d12,stroke-width:1.5px;
    classDef cat     fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
    classDef ent     fill:#ecfeff,stroke:#0891b2,color:#083344;

    GC[🌐 Global Compliance Catalog<br/>central · versioned · maintained by Vyra]:::central
    GC ==> SYNC[Sync service · periodic propagation]:::sync

    subgraph E1["ENTERPRISE A · one graph"]
        direction LR
        A_C["Catalog nodes<br/>(:Catalog) — synced library"]:::cat
        A_E["Enterprise nodes<br/>(:Enterprise) — own context + history"]:::ent
        A_C --- A_E
    end

    subgraph E2["ENTERPRISE B · one graph"]
        direction LR
        B_C["Catalog nodes<br/>(:Catalog) — synced library"]:::cat
        B_E["Enterprise nodes<br/>(:Enterprise) — own context + history"]:::ent
        B_C --- B_E
    end

    SYNC --> A_C
    SYNC --> B_C
```

**Reading the diagram:** one central catalog is maintained once and **synced down** into every enterprise's own graph, updating only the `:Catalog` side. Each tenant's `:Enterprise` data is never touched by the sync and never leaves its own graph — the two simply coexist, joined by relationships, inside one boundary per enterprise.

## 3.3 Ownership & Propagation

Each sub-graph has a clear owner — the service or agent responsible for authoring it — and a change made by one owner flows to the others *through the shared graph*, never by writing into another's territory:

- The **catalog ingester** owns the Knowledge sub-graph (regulations → obligations → controls). When a regulation is revised, the change lands here, and everything downstream now reads against the new version.
- The **enterprise sync** owns enterprise context (organization, roles, facilities, assets) and the links that place each asset under the controls that apply to it.
- The **events sink** owns the live operational sub-graph. When a signal arrives against an asset, it resolves which controls and obligations already cover that asset and derives the follow-up task automatically — the operating loop advancing on its own, one hop at a time.
- **Agents** own their own contributions: they reason over the graph and record a recommendation as a first-class node, under human-approval autonomy — proposing, never silently rewriting what another owner authored.

```mermaid
graph LR
    classDef svc    fill:#faf5ff,stroke:#7c3aed,color:#3b0764,stroke-width:1.5px;
    classDef know   fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
    classDef oper   fill:#ecfeff,stroke:#0891b2,color:#083344;
    classDef intel  fill:#fef2f2,stroke:#dc2626,color:#450a0a;
    classDef exec   fill:#fefce8,stroke:#ca8a04,color:#422006;
    classDef assure fill:#f0fdf4,stroke:#16a34a,color:#052e16;

    CI[Catalog ingester]:::svc == owns ==> K[📘 Knowledge]:::know
    ES[Enterprise sync]:::svc == owns ==> O[🏭 Operational]:::oper
    EV[Events sink]:::svc == owns ==> O
    AG[Agent runtime]:::svc == owns ==> I[🔍 Intelligence]:::intel

    K -->|applies to| O
    O -->|surfaces| I
    I -->|drives| E[⚙️ Execution]:::exec
    E -->|proves| A[✅ Assurance]:::assure
    EV -->|derives work| E
```

**Reading the diagram:** the **thick "owns" arrows** show who authors each sub-graph; the **thin arrows** are how a change propagates *through the shared graph* — no owner writes into another's territory.

The through-line: a regulation change, an incident, a signal, an agent's recommendation each land in their **own** sub-graph, and the **relationships between sub-graphs** carry the consequence forward. That is exactly what makes the twin traceable end to end — and what Part IV shows you how to walk.

**Sync-run attribution (2026-09-22):** every node and edge written by any of the three batch orchestrators (`cli/orchestration/{index,catalog-sync,enterprise-sync}.ts`) is stamped `syncedAt` (write-time `datetime()`) and `sourceRevision` (the semantic contract's `v2.version`) unconditionally, in `cli/runtime/repo.ts`'s `loadNodes`/`loadEdges` — never optional, never defaulted. `GET /knowledge/sync-status` exposes the graph-wide `max(syncedAt)` as "how current is our regulatory posture," surfaced in `ui/src/features/knowledge/knowledge.tsx`.

---

# Part IV · Working with the Graph

Every compliance question is a **walk along the traceability chain** — the operating loop from §1.2, followed in one direction or the other. Read left to right, you go **forward**: from a regulation, down to the evidence that proves it. Read right to left, you go **reverse**: from a finding or a piece of evidence, back to the obligation and regulation it answers to.

```mermaid
graph LR
    classDef k fill:#eef2ff,stroke:#4f46e5,color:#1e1b4b;
    classDef o fill:#ecfeff,stroke:#0891b2,color:#083344;
    classDef i fill:#fef2f2,stroke:#dc2626,color:#450a0a;
    classDef e fill:#fefce8,stroke:#ca8a04,color:#422006;
    classDef a fill:#f0fdf4,stroke:#16a34a,color:#052e16;

    REG[Regulation]:::k --> REQ[Obligation]:::k --> CTL[Control]:::k
    CTL --> AST[Asset]:::o --> INC[Incident]:::o --> FND[Finding]:::i
    FND --> RSK[Risk]:::i
    FND --> CAPA[CAPA]:::e --> VER[Verification]:::e --> EVD[Evidence]:::a
```

- **Forward** (`Regulation → … → Evidence`): *"What do we do about this rule, and can we prove it?"*
- **Reverse** (`Finding → … → Regulation`): *"Which obligation does this failure implicate?"*
- **Sideways**: the same chain answers posture questions — asset risk, vendor exposure, CAPA closure rate — by pivoting at any node.

Every named query below is one of these walks. The rest of this part is a **developer reference**: the exact Cypher the API is built on.

## Sample Queries (developer reference)

### Forward Traceability — Regulation to Evidence
*"Show me everything under OSHA"*
```cypher
MATCH (reg:Regulation {id: 'REG-OSHA'})
      <-[:GOVERNED_BY]-(inc:Incident)
      -[:INVOLVES]->(ast:Asset)
MATCH (inc)-[:OCCURRED_AT]->(fac:Facility)
OPTIONAL MATCH (inc)-[:HAS_FINDING]->(fnd:Finding)
OPTIONAL MATCH (fnd)-[:ANALYSED_BY]->(rca:RCA)
OPTIONAL MATCH (rca)-[:REQUIRES_CAPA]->(capa:CAPA)
RETURN reg, inc, ast, fac, collect(fnd) AS findings, collect(rca) AS rcas, collect(capa) AS capas
```

### Reverse Traceability — Finding to Regulation
*"Which regulations are implicated by this finding?"*
```cypher
MATCH (fnd:Finding {id: 'FND-001-01'})
      <-[:HAS_FINDING]-(inc:Incident)
      -[:GOVERNED_BY]->(reg:Regulation)
RETURN fnd, inc, collect(reg) AS regulations
```

### Execution Traceability — Task to Regulation
*"Why is this task on the calendar?"* — the third walk, alongside Forward/Reverse above: not audit-driven (`Incident`-anchored) but plan-driven (`Task`-anchored), following the catalog's own `Schedule -> Task -> Control -> Obligation` chain (Part II's Layered Graph Model) one hop further to the `Regulation`/`Standard` it ultimately implements. `:Catalog`-origin data only — legacy per-incident `Task`s have no `IMPLEMENTS -> Control` edge.
```cypher
MATCH (t:Task {id: 'TSK-0001'})-[:IMPLEMENTS]->(ctl:Control)
      -[:IMPLEMENTS]->(req:Obligation)-[:DEFINED_BY]->(cla:Clause)
      -[:BELONGS_TO]->(source)   // source is a Regulation or a Standard — Clause's parent is polymorphic
RETURN t.name, ctl.name, req.name, labels(source) AS sourceType, source.name
```

### Incident Impact Analysis — Asset Risk Propagation
*"Which assets carry the highest residual risk?"*
```cypher
MATCH (inc:Incident)-[:INVOLVES]->(ast:Asset)
MATCH (inc)-[:OCCURRED_AT]->(fac:Facility)
RETURN ast.id, ast.name, fac.id, max(toInteger(inc.residualRisk)) AS maxRisk, inc.riskRating
ORDER BY maxRisk DESC
```

### Vendor Risk Exposure
*"Which vendors are linked to critical incidents?"*
```cypher
MATCH (inc:Incident {riskRating: 'Critical'})-[:MANAGED_BY]->(vnd:Vendor)
MATCH (inc)-[:INVOLVES]->(ast:Asset)
RETURN vnd.id, vnd.name, count(inc) AS incidentCount, collect(ast.name) AS assets
ORDER BY incidentCount DESC
```

### Compliance Posture — CAPA Closure Rate
*"What is the end-to-end CAPA resolution rate?"*
```cypher
MATCH (fnd:Finding)-[:ANALYSED_BY]->(rca:RCA)-[:REQUIRES_CAPA]->(capa:CAPA)
OPTIONAL MATCH (capa)<-[:CLOSES]-(ver:Verification)
RETURN
    count(DISTINCT capa) AS totalCAPAs,
    count(DISTINCT ver) AS verifiedCAPAs,
    round(100.0 * count(DISTINCT ver) / count(DISTINCT capa)) AS closureRatePercent
```

### Compliance Coverage — Which Controls Cover This Asset
*"What Controls and Obligations apply to this Asset?"*
```cypher
MATCH (a:Asset {id: 'AST-001'})-[:COVERED_BY]->(ctl:Control)-[:IMPLEMENTS]->(req:Obligation)
RETURN a.name, a.category, collect(DISTINCT ctl.name) AS controls, collect(DISTINCT req.name) AS requirements
```

### Continuous Monitoring — Regulation Coverage
*"Which regulations are covered by continuous monitoring?"*
```cypher
MATCH (reg:Regulation)<-[:GOVERNED_BY]-(inc:Incident)
WHERE inc.continuousMonitoring IS NOT NULL AND inc.continuousMonitoring <> ''
RETURN reg.name, collect(DISTINCT inc.continuousMonitoring) AS monitoringCapabilities
```

---

# Appendix A · Node Catalog

Complete property-level reference for every node type, grouped by domain. *Parenthetical build-phase tags (e.g. "Phase 3") are provenance markers tied to the history in Appendix F; they carry no meaning for reading the schema itself.*

## Knowledge Graph

### `Regulation`
Regulatory frameworks and standards that apply to the organization.

| Property | Type | Example |
|---|---|---|
| id | string | `REG-OSHA`, `REG-ISO_45001` |
| name | string | `OSHA`, `EU GMP Annex 1` |
| version | string | `1.0` |
| status | string | `active` |

**Seed data (16 regulations, enterprise pipeline, unlabeled):**  
OSHA, NBC India, ISO 45001, US FDA GMP, EU GMP Annex 1, ISO 13485, FSMA, HACCP, FSSAI Schedule 4, USP, FDA Water Systems Guidance, ISO 22000, ISO 17025, FSSAI Packaging Rules, IEC 62443, NIST CSF

**Plus 12 catalog regulations (`:Catalog` label, `cli/orchestration/catalog-sync.ts`)** — Industrial Parks/Warehouse/3PL vertical, India + UK. New props: `authorityId`, `catalogVersion`, `effectiveFrom`, `supersededBy` (self-referential — a repealed regulation is superseded, never deleted).

**`ruleId` / `GOVERNED_BY` (2026-11-16, `applicability.md` §7 step 2):** every CPCB `Regulation` carries a flat `ruleId` FK, compiled into a `GOVERNED_BY -> ApplicabilityRule` edge (below) — the regulation-level applicability trigger, structured.

**`catalogVersion`/`supersededBy` are now exercised, not just declared (2026-09-22):** `REG-001` (`National Building Code of India (NBC) 2016, Part 4 - Fire and Life Safety`) carries `supersededBy: 'REG-001-V2'`; `REG-001-V2` is a real second version (`catalogVersion: '2.0'`, `effectiveFrom: '2026-01-01'`) generated by `cli/scripts/convert-catalog-seed.ts`. `GET /knowledge/regulations/:id/history` returns the full version chain for either id, surfaced in `ui/src/features/knowledge/knowledge.tsx`'s version-history strip. Every other regulation keeps `catalogVersion: '1.0'`, `supersededBy: ''`.

---

### `Authority`
Regulatory body that issues or enforces a `Regulation` (Knowledge, `:Catalog`).

| Property | Type | Example |
|---|---|---|
| id | string | `AUTH-001` |
| name | string | `Bureau of Indian Standards` |
| abbreviation | string | `BIS` |
| authorityType | string | `National Standards Body` |
| jurisdictionId | string | `JUR-INDIA` |

**8 authorities**, seeded from `.design/.docs/data.csv`'s `02_Regulatory_Authorities` worksheet.

---

### `Standard`
Industry/international standard (Knowledge, `:Catalog`) — a `Clause`'s source document, alongside `Regulation`.

**10 standards** (ISO 45001, ISO 14001, NFPA 25, BS 9999, …), seeded from `04_Standards`. Props unchanged from the original `v2.ts` shape (`body`, `referenceDoc`, `version`).

---

### `Clause` / `Obligation`
`Clause` (Knowledge, `:Catalog`) belongs to exactly one of `Regulation` or `Standard` (`regulationId` XOR `standardId` populated per row — never both, per `05_Clauses`' `Source Type`/`Source ID` columns). `Obligation` (Knowledge, `:Catalog`) is `06_Obligations` mapped 1:1 — `ObligationID → id`, `Mandatory (Y/N) → mandatory`. Named `Obligation` rather than the more generic `Requirement` because the source data, ISO 37301 terminology, and the ingested `ObligationID` key all already agree on this term — see Appendix F, 2026-09-09.

**34 clauses, 34 obligations.**

**`sourceDocumentId`/`sourceAnchor` (2026-09-22):** every `Clause` carries `sourceDocumentId: '<RegulationID|StandardID>-DOC'` and `sourceAnchor: 'Clause <Clause Number>'`, synthesized from `05_Clauses`' real `Source ID`/`Clause Number` columns — the actual in-document locator the source data has, not a fabricated page/paragraph number it doesn't. Each `Obligation` inherits its parent `Clause`'s span (an obligation has no independent document position). Surfaced as a "Source" line per chain link in `ui/src/features/knowledge/knowledge.tsx`.

**`reportId`** — an optional flat FK to the `Report` an `Obligation` requires filing (e.g. CPCB's Form V). Populated for 24 of the 29 CPCB `:Catalog` obligations (the other 5 are internal-NC-log-only — no distinct external filing, see `Report` below).

**`tags` (2026-10-03):** `string[]`, backs the `catalog_search` full-text index (see `Report`'s entry below for the full writeup — same mechanism, repeated once per node type rather than per type here).

---

### `Report`
A recurring statutory filing requirement an `Obligation` names (e.g. CPCB's Form V Annual Environmental Statement to SPCB). Knowledge, `:Catalog` — amortized-once catalog data, same shape as `Obligation`/`Control`, not tenant-specific. Distinct from `ReportSubmission` (Assurance Graph, below), which is the tenant's actual per-period filing event against this requirement.

| Property | Type | Example |
|---|---|---|
| id | string | `RPT-CPCB-01` |
| name | string | `Form V (Annual Environmental Statement)` |
| reportType | string | `statutory` |
| authorityId | string | flat reference to `Authority` — same "no dedicated rel" convention as `Control.riskId`; the traversable edge to `Authority` belongs on `ReportSubmission` (`SUBMITTED_TO`), the actual filing event |
| cadenceUnit / cadenceInterval | string | `month` / `3` — periodic component, reusing `Schedule`'s exact property names. Blank when the filing is purely event-triggered (no periodic component) |
| triggerCondition | string | `statutory deadline: Sep 30`, `90-120 days pre-expiry`, `at NOC renewal` — event component. A filing can have a period, a trigger, both (hybrid, e.g. "Quarterly / at NOC renewal"), or in practice always at least one |
| cadenceRaw | string | the original source text verbatim (e.g. `Quarterly / at NOC renewal`) — kept beside the structured split, same "raw text alongside structured chain" discipline `Incident.escalationPath`/`ESCALATES_TO` already uses, so nothing is lost if the split is ever wrong |
| tags | string[] | `['CPCB', 'statutory', 'SPCB']` |

**Cadence is split, not one free-text field (corrected 2026-10-03).** The original single `cadence` string conflated a periodic schedule and an event trigger — CPCB's own `report_cadence` text does the same thing in its source data (e.g. "Quarterly / at NOC renewal" is both at once). `cli/scripts/convert-cpcb-seed.ts`'s `parseCadence()` derives `cadenceUnit`/`cadenceInterval`/`triggerCondition` from `cadenceRaw`, handling all three shapes (pure periodic, pure event, hybrid) via one small parser rather than per-row hardcoding.

**19 reports**, live via `cli/orchestration/catalog-sync.ts --authority=cpcb`, deduped on the full `(report_type, report_authority, report_cadence)` tuple from `cpcb_spo_map.json` — not `report_type` alone, since the same report name genuinely recurs at different cadences across obligations in the source data.

---

### Catalog full-text search — `tags` + `catalog_search` index (2026-10-03)

`Regulation`, `Clause`, `Obligation`, `Control`, and `Report` each carry a `tags: string[]` property — e.g. an `Obligation`'s tags are `['CPCB', <CPCB spo.subject>, <CPCB spo.predicate>, 'Mandatory']`; a `Regulation`'s are `['CPCB', <issuing Authority's abbreviation>, 'India']`. The authority/board name (`'CPCB'`) is one of these tag values, not a separate structural label — a tenant searching "CPCB" and a tenant searching "DG Set" use the same mechanism.

A multi-label full-text index, `catalog_search` (`cli/projection/index.ts`'s `indexesCypher`, regenerated into `cli/cypher/indexes.cypher` every ingest run — **do not hand-edit that file**, it's overwritten), covers `[name, text, description, tags]` across all five types:

```cypher
CALL db.index.fulltext.queryNodes('catalog_search', 'DG') YIELD node, score
RETURN labels(node), node.id, node.name, score ORDER BY score DESC
```

A listed property absent on a given label (e.g. `Report` has no `text`) is simply skipped for that node, not an error — this is standard Neo4j full-text index behavior, not something this schema has to work around.

**Schema is general, not CPCB-specific** — `tags` is declared on the TypeSpec for all five types in `v2.ts`, so any future authority board populates the same column and gets full-text search for free. `v2.ts`'s `PropMap` type gained `isArray`/`delimiter` to support this: a CSV cell like `"CPCB|SPCB|India"` compiles to a real `string[]` property (`cli/compiler/index.ts`), not a single delimited string.

---

### Catalog ingestion — per-authority folders, `--authority` flag (2026-10-03)

Each regulatory board/authority is ingested from its own `cli/feeds/csv/catalog/<authority>/` folder (currently just `cpcb/`) rather than one flat `catalog/` directory shared by every board. Filenames inside a board folder are a fixed convention — `authorities.csv`, `jurisdictions.csv`, `regulations.csv`, `standards.csv`, `clauses.csv`, `obligations.csv`, `complianceAreas.csv`, `controls.csv`, `reports.csv`, `tasks.csv`, `schedules.csv`, `subjectTypes.csv`, `applicabilityAttributes.csv`, `applicabilityRules.csv` — mapped to entity type by filename, not by a per-board registration list (`cli/orchestration/catalog-sync.ts`'s `FILENAME_TO_ENTITY_TYPE`). Dropping a correctly-named file into a new board's folder is the whole registration; nothing else needs editing to onboard a new board.

`catalog-sync.ts` now requires `--authority=<folder>`, e.g. `--authority=cpcb` — there is no "ingest everything" default, since that was the actual bug this replaces (the flat `catalog/` directory silently mixed unrelated boards together). `./ingest.sh` loops over every subfolder of `catalog/` except `ignore/`, calling `catalog-sync.ts --authority=<board>` once per board.

**A board's folder is self-contained** — even for reference data that is conceptually shared across boards (`Jurisdiction`, `ComplianceArea`), each board's folder carries the rows its own data references (e.g. `cpcb/jurisdictions.csv` has just `JUR-INDIA`). `MERGE`-by-id makes this safe to repeat: a second board redefining `JUR-INDIA` identically is a harmless no-op, not a collision.

**A board's `edges/` subfolder carries many-valued relationships (2026-11-16, first used by `RULE-AIR_ACT_1981 -[:TESTS]-> {dgCapacityKva, boilerCapacityTph}`)** — the embedded-FK mechanism every node feed above uses (one column, one target per row) can't produce two edges from one row. `cli/feeds/csv/catalog/cpcb/edges/rule_attribute.csv` is filename-mapped the same convention way, just to an `EdgeDef` (`catalog-sync.ts`'s `FILENAME_TO_EDGE_DEF`) instead of an entity type, and compiled via `compileEdges` instead of `compile`. Same mechanism the retired `enterprise-sync.ts` used for `Contract -[:COVERS]-> Facility`, now live in the catalog pipeline too.

**The pre-existing Fire Safety/Building Code demo catalog (the original `REG-001`–`REG-011`, 34 clauses/obligations, 30 `:Catalog` controls this document described in earlier revisions) now lives under `cli/feeds/csv/catalog/ignore/`, excluded from ingestion.** As of 2026-10-03 the live graph was cleaned and re-seeded CPCB-only — node counts stated elsewhere in this document for that original dataset (e.g. `Control`'s "15 controls... + 30 controls", `Clause`/`Obligation`'s "34 clauses, 34 obligations") describe data that is **not currently in the live graph**, not a claim about today's database. Re-ingesting that board (moving `ignore/` back to a named folder, e.g. `fire-safety/`) would restore it additively alongside `cpcb/` — nothing about the per-authority design prevents multiple boards coexisting, only one happens to be loaded today.

---

### `Control`
Policies, SOPs, and operational procedures that implement obligations.

| Property | Type | Example |
|---|---|---|
| id | string | `CTL-001-01`, `CTRL-004` |
| name | string | `Fire Safety SOP`, `Fire Hydrant System Pressure Test` |
| controlType | string | `policy-sop` (legacy), `Preventive`/`Detective` (`:Catalog` rows) |
| owner | string | `Facility & EHS` (legacy rows only) |
| obligationId | string | `REQ-XXX` (legacy) / `OBL-0004` (`:Catalog`) — FK to Obligation |
| complianceAreaId | string | `CA-002` (`:Catalog` rows only) — FK to ComplianceArea |
| riskId | string | `RSK-013` (`:Catalog` rows only, flat reference — no dedicated rel; the catalog `17_Risk_Register` taxonomy this points at is not yet ingested) |
| clauseId / standardId / regulationId / authorityId | string | (`:Catalog` rows only, flat reference — already reachable via `Obligation -> Clause -> Regulation/Standard`, no duplicate rel added) |
| status | string | `active` |
| sourceText | string | `Emission test + log` — the obligation-control-matrix boards only (`activity-model-plan.md` D10): the PDF's verbatim `C: ...` control text, backfilled from `.design/reasoning-engine/sample.md` since `name`/`description` were already paraphrased during Phase 1 ingestion and never retained it. Deterministic, positionally-matched backfill — unset where the source and graph item counts for a (`SubjectType`, `Framework`) group don't align exactly, a documented absence rather than a guess (`cli/scripts/backfill-control-source-text.ts`) |

**15 controls** (legacy enterprise pipeline, unlabeled, per-incident numbering `CTL-{incident}-{seq}`, from the "Policies & SOPs" column) **+ 30 controls** (`CTRL-001`–`CTRL-030`, `:Catalog` label, from `08_Operational_Controls` — a reusable control catalog, not per-incident) — same dual-origin coexistence pattern as `Regulation`/`Regulation:Catalog`.

**Plus a fourth origin, `:AgentProposed` (Phase 7, 2026-08-16):** created live when a human approves a `control-recommendation` `Decision` — `id: CTL-{decisionId}`, `controlType` = the Decision's `recommendedControlType`, `description` = the Decision's `rationale`, `status: 'proposed'`. Same structural-label reasoning as Phase 0.5's `:Catalog` convention. `getCoverageScore()` filters explicitly to `Control:Catalog`, so `:AgentProposed` controls are excluded from the coverage percentage until a real "verified operational" status transition exists (deliberately out of scope for Phase 7 — see `plan.md`).

**`docType` (2026-09-22)** — a `policy` / `sop` discriminator, independent of `controlType`, added to the 15 `knowledge/controls.csv` rows only (an editorial split — see `cli/feeds/csv/knowledge/controls.csv`); the 30 `:Catalog` rows never populate it, so `controlType`'s Preventive/Detective/Corrective vocabulary for that feed is untouched. Supersedes the note below for the legacy feed specifically — `controlType` itself still doesn't carry the split, `docType` does.

**`controlType` doesn't split Policy from SOP, and can't (investigated 2026-08-23)** — neither Control origin's source data carries a real document-type discriminator; see `plan.md`'s Gap Review for the evidence.

---

### `Activity`
The reusable action a `Control` requires — distinct from the `Control` itself, so that two frameworks requiring "the same" underlying action (e.g. CPCB's emission test and ISO's "same emission test," `control-matrix-plan.md`) resolve to one canonical entity instead of two. `activity-model-plan.md`: every `Control` feeding the obligation-control-matrix boards gets its own 1:1 `Activity` at ingestion time (D7, `cli/scripts/generate-matrix-activities-and-tasks.ts`); `correlation-intelligence` merges two Controls' Activities onto one canonical node on a confirmed cross-framework match (D5/D6), deleting the stale edges rather than leaving a dangling duplicate. `name`/`evidenceMethod`/`evidenceDescription` start as D7's Control-name placeholder and are overwritten once `activity-resolution-intelligence` decomposes the Control's `sourceText` (D11/D12).

| Property | Type | Example |
|---|---|---|
| id | string | `ACT-AA-02` |
| name | string | `Conduct emission test` — D7's fallback is a copy of the owning `Control.name`, overwritten on decomposition |
| description | string | optional |
| evidenceMethod | string | `Lab` / `Manual Log` / `Mobile` / `IoT` / `Document` — same controlled vocabulary as `Task.evidenceMethod` below, reused rather than duplicated; set by `activity-resolution-intelligence`, stamped onto every `Task -[:INSTANCE_OF]-> Activity` at the same time |
| evidenceDescription | string | `Emission test log` — short free-text label for the specific artifact, alongside the controlled-vocabulary `evidenceMethod` |
| decompositionStatus | string | `decomposed` \| `low-confidence` — explicit, queryable state (`foundation.md`'s "every gap is documented graph state") rather than inferring "not yet decomposed" from `name === Control.name`. `low-confidence` leaves `name`/`evidenceMethod`/`evidenceDescription` at D7's fallback rather than guessing |
| confidence / rationale / agentId / decomposedAt | float / string / string / datetime | stamped by `activity-resolution-intelligence` on every decomposition attempt, confirmed or not |

`:Catalog`, zero seed data, live-write-only — same precedent as `Contract`/`Signal`/`CutoverCriterion`: idempotency via `MERGE`-by-id, no `CREATE CONSTRAINT`.

---

### `ComplianceArea`
Compliance domain taxonomy (Knowledge, `:Catalog`) — the shared vocabulary that links `Control` and `Asset` (see `IN_COMPLIANCE_AREA`/`BELONGS_TO`/`COVERED_BY` in Appendix B).

| Property | Type | Example |
|---|---|---|
| id | string | `CA-002` |
| name | string | `Fire Suppression Systems` |
| description | string | `Hydrants, sprinklers/ESFR, fire pump houses, and portable fire extinguishers.` |

**10 compliance areas**, 1:1 from `07_Compliance_Areas`.

---

### `SubjectType`
The entity type a CPCB obligation's regulated subject names (Knowledge, `:Catalog`, reference data) — bridge vocabulary between an `Obligation`'s `spo.subject` (e.g. `DG Set`, `Site`) and a tenant's own `Organisation`/`Facility`/`Asset`. `applicability.md` §3, step 1 — `SubjectType` and `ApplicabilityAttribute` are seeded; the tenant-side `Asset -[:OF_TYPE]-> SubjectType` classification (step 3) is now live (2026-11-18, see Appendix B's `OF_TYPE` entry); `ApplicabilityRule` and the `Applicability` node (step 4's evaluator) remain not yet built.

A managed, growable registry as of 2026-11-22 (`subtype-registry-plan.md`) — direct Vyra Central admin add/edit/retire, no Decision gate (the only actor is the central catalog admin; no second party to check). `id` is immutable always; `name`/`description` are freely editable. `bindsAt` ("Category" in the UI — `ui/src/features/catalog/catalog.tsx`'s Classifications tab) was immutable always until the same-day Classifications restructure, which added a real edit path gated behind the same usage view retire uses: a category change is rejected if the row has any real `BINDS_TO_TYPE`/`OF_TYPE` reference (`spec.ts`'s `isValidSubjectTypeUpdate`), same rationale as retire — a category change on an in-use row would otherwise silently strand those references. Retire (never delete) is gated behind a usage view that sums the central `BINDS_TO_TYPE` Obligation count and a cross-tenant `OF_TYPE` Asset count (looped across every registered tenant's own database — `api/modules/catalog/repo.ts`'s `getSubjectTypeUsage`). The tenant-side "none of these fit" escalation from Annotate's classification dropdown remains deferred (would need a real Decision-gated propose/ratify step, since that's the one actor pair — tenant reviewer vs. central authority — that actually needs a check).

**Governing rule, added 2026-11-22 after a fabricated row (`ST-WATER-SOURCE`) made it into the registry and was then used to reclassify `Borewell-01` away from `applicability.md` §6's correct documented-unmapped-asset state:** a row is only legitimate if a real `Obligation.BINDS_TO_TYPE` points at it. The direction is obligation → vocabulary, never asset → vocabulary — don't mint a row just so an unmapped asset has something to resolve to; "no `SubjectType` covers this asset" is itself a valid, first-class outcome (`foundation.md` §2's documented-absence guarantee), not a gap the registry exists to paper over.

**`General` category, added 2026-11-22.** A fourth `bindsAt` value alongside `Organisation`/`Facility`/`Asset`. **Definition: everything owned by a site/organisation — not a discrete physical asset** (shown as the Category's own helper text in `catalog.tsx`'s add/edit forms). Deliberately names no tenant node type, so a `General` row is never a valid `OF_TYPE` target; it's descriptive catalog vocabulary only. `ST-DEEP_BURIAL_PIT` and `ST-HAZARDOUS_WASTE_YARD` were reclassified `Asset` → `General` the same day on exactly this basis — a facility's waste-handling infrastructure, owned by the site rather than tracked as a discrete piece of equipment like `ST-DG_SET`/`ST-BOILER`. Both had real live usage at the time — `ST-HAZARDOUS_WASTE_YARD` carried 2 `BINDS_TO_TYPE` Obligations (`HW-01`, `HW-03`) and 4 tenant `Asset.OF_TYPE` classifications in `orchid`; `ST-DEEP_BURIAL_PIT` carried 1 — so the usage-zero gate above correctly rejected the change via the normal API path. The reclassification was forced through directly via `repo.ts`'s `updateSubjectType` (bypassing only the gate, not the function itself, so central write + tenant fan-out + CSV seed sync all still ran correctly) as a deliberate one-time admin override, not a product feature — there is no "force" flag in the API or UI. **Known resulting inconsistency, accepted deliberately:** those 2 Obligations and 5 Asset classifications now reference a `General`-categorized row despite `General` being defined as "never classified" — this doesn't break any live code path (`onboarding/repo.ts`'s `LIST_OBLIGATION_MAPPINGS` resolves `BINDS_TO_TYPE`/`OF_TYPE` by id, not by `bindsAt`), but a future `ApplicabilityRule`/`Applicability` evaluator (`applicability.md` §7 step 4, not yet built) that assumes "General-bound Obligations have no real tenant target" will need to account for this pre-existing exception.

**Replicated, not centrally-read, by every tenant query** — `Obligation.BINDS_TO_TYPE` and `Asset.OF_TYPE` both join against `SubjectType` in the *same single Cypher statement* as the tenant's own data (`onboarding/repo.ts`'s `LIST_OBLIGATION_MAPPINGS`, `agents/tools/graph-read.ts`'s `fetchAssetSubjectTypes`), which Neo4j can only do within one database — so each tenant's database carries its own copy, seeded at provisioning by `catalog-sync.ts`'s CSV replay, same as every other `:Catalog` node type. A bug surfaced 2026-11-22: the admin registry's add/update/retire originally wrote only to the central database, so a newly-added type was invisible to every tenant-scoped classification dropdown and agent, and even a direct `OF_TYPE` write would have silently no-opped (`MATCH` on a node that doesn't exist in that tenant's database). Fixed by fanning each write out to every *currently-registered* tenant's database (`repo.ts`'s `replicateToTenants`) in addition to central, and by also upserting `cli/feeds/csv/catalog/cpcb/subjectTypes.csv` (`catalog/subject-type-seed.ts`) so a tenant provisioned *after* an admin change still gets it via the normal CSV-driven `catalog-sync.ts` replay — verified against a from-scratch database. Both halves closed 2026-11-22.

| Property | Type | Example |
|---|---|---|
| id | string | `ST-DG_SET` |
| name | string | `DG Set` |
| bindsAt | string | `Organisation` \| `Facility` \| `Asset` \| `General` — which tenant node type this subject resolves to; `General` resolves to none, by design |
| description | string | |
| status | string | `active` \| `retired` — unset on all 11 seeded rows (reads `coalesce(status, 'active')`); set only by `retireSubjectType` |

**11 subject types**, split from the CPCB feed's 12 raw `spo.subject` strings (3 compounds split, 1 renovation-qualifier variant merged into `Site`) minus a `Vendor` type deliberately not seeded — `HW-02`'s `DG Set / Vendor` binds to `ST-DG_SET` only; the vendor is a responsible party, not a regulated entity type. Plus whatever an admin has added live via the registry since.

---

### `ApplicabilityAttribute`
A standard fact an `ApplicabilityRule` may test (Knowledge, `:Catalog`, reference data) — e.g. `dgCapacityKva` for the Air Act's DG-capacity threshold. `applicability.md` §3, step 1.

| Property | Type | Example |
|---|---|---|
| id | string | `ATTR-DG_CAPACITY_KVA` |
| name | string | `dgCapacityKva` |
| dataType | string | `string` \| `number` \| `boolean` |
| unit | string | `kVA` (blank where not applicable) |
| description | string | |

**10 attributes** — the 7 seeded in step 1, plus 3 added in step 2 (`plasticBulkUser`, `eWasteBulkConsumer`, `batteryBulkConsumer`) once their regulations' trigger text ("bulk consumer"/"above thresholds") got a real `ApplicabilityRule` rather than being left unconditional. Every attribute is now read by at least one `ApplicabilityRule`'s `TESTS` edge below.

---

### `ApplicabilityRule`
Structured form of a regulation's applicability trigger (Knowledge, `:Catalog`, reference data) — `applicability.md` §3/§7, step 2. One rule per `Regulation`, reached via `GOVERNED_BY` below.

| Property | Type | Example |
|---|---|---|
| id | string | `RULE-AIR_ACT_1981` |
| name | string | `Air Act applicability` |
| triggerRaw | string | verbatim source trigger text — same value as the governing `Regulation.description`, copied rather than re-derived, so the rule is self-contained once `Applicability` evaluation (step 4) starts reading from it instead of the regulation |
| ruleVersion | string | `1.0` |

**Not a nested `predicates: [{attribute, op, value}]` property** — `applicability.md`'s schema table described that shape conceptually, but Neo4j node properties can't hold nested objects. The actual representation is graph-native: each predicate is a `TESTS` edge to an `ApplicabilityAttribute` (below), the same "properties live on the edge" idiom `COVERED_BY`'s `origin`/`confidence` already uses. `op`/`value` on that edge are **not populated yet** — the CPCB source data names which fact a trigger tests (e.g. DG capacity) but never gives the actual notified number (`cpcb_spo_map.json`'s own `meta.note`: *"numeric limits vary by state PCB... validate against the current gazette text"*); that's step 4 (evaluator) work, once a human or agent sources the real threshold.

**11 rules**, one per CPCB regulation. 8 carry at least one `TESTS` edge (`AIR_ACT_1981` carries two — DG capacity and boiler capacity are independently gating); `WATER_ACT_1974`, `EPA_1986`, and `HWM_RULES_2016` carry none — their trigger text is activity-based ("any establishment generating/discharging...") rather than threshold-based, so the rule is unconditionally applicable given the regulated activity is present. That's the safe error direction per `applicability.md`'s D3: a wrong `applicable` costs effort, never silent non-compliance.

---

## Execution Graph

### `Task`
Compliance activities that must be performed to maintain or restore compliance.

| Property | Type | Example |
|---|---|---|
| id | string | `TSK-001-01`, `TSK-SIG-TEST-001` (signal-driven) |
| name | string | `Inspect detector` |
| owner | string | `Priya Nair - QA Executive` (legacy) / `Priya Nair` (signal-driven, resolved live via `Asset -[:LOCATED_AT]-> Facility <-[:WORKS_AT]- Person`, Phase 6 — falls back to `'UNKNOWN'` only if nobody `WORKS_AT` that facility) |
| frequency | string | `incident-driven`, `signal-driven` |
| priority | string | `Critical` |
| dueDate | datetime | `2026-05-03 17:36` |
| workflowId | string | FK to Workflow |
| evidenceRequired | string | `yes` |
| controlIds / obligationIds | string[] | native array props, signal-driven Tasks only — every `Control`/`Obligation` the triggering `Asset` is covered by (via `COVERED_BY`), not a single FK, since one Asset can match multiple Controls under one ComplianceArea |
| controlId | string | `CTRL-001` (`:Catalog` rows only) — FK to Control, singular (one Task template implements exactly one Control, per `09_Task_Master`'s `Control ID` column) |
| status | string | `open` / `in-progress` / `done` / `closed` (fixed vocabulary, enforced by `api/modules/execution/spec.ts`; `closed` stays terminal so existing `status <> 'closed'` dashboard queries are unaffected) |
| statusUpdatedAt | datetime | set by `PATCH /execution/tasks/:id` (2026-09-22) — the first task-completion write path; wired into `ui/src/features/calendar/calendar.tsx`'s per-row status control |
| lastTriggeredAt | datetime | `:Catalog` rows only, non-Fixed-schedule tasks — set when the task's trigger condition fires (see below) |
| evidenceMethod | string | `Lab`, `Manual Log`, `Mobile`, `IoT`, `Document` — how evidence for this task is captured (2026-10-03, schema only, no data yet). `Lab` is the resolution for WINAIM's `LabReport`/`EvidenceType` concepts (`domain-extension.md` §8.3) — no separate node, a Task's `evidenceMethod` plus the resulting `Evidence.type` already say what kind of proof is expected |
| vendorId | string | FK to `Vendor`, for vendor-executed tasks (e.g. AMC-performed stack monitoring) — designed, not yet active; see `ASSIGNED_TO` in Appendix B |

**Signal-driven Tasks** are created live by the events sink when a signal arrives, not by the batch ingest — see §3.3.

**Event-triggered `:Catalog` Tasks (2026-09-22):** of the 60 `:Catalog` Tasks, 50 have a `Schedule` (`Schedule Type = Fixed`, see `Schedule` below) and start `status: 'open'`. The other 10 have no `Schedule` and start `status: 'closed'` (dormant, pending their trigger) — split by trigger shape: 8 Sensor/Event/Condition-triggered tasks are reactivated by the live Signal ingress (`api/modules/operational/repo.ts`'s `CREATE_SIGNAL_AND_TASK`, keyed on shared `Control` coverage with the triggering Signal's Asset); 2 Risk/AI-triggered tasks are reactivated by `agents/tools/graph-write.ts`'s `reactivateRiskAndAiTriggeredTasks()`, called once per `agents/scheduler.ts` cycle (pure graph read/write, no Ollama call) — Risk-triggered via the real `Task -[:IMPLEMENTS]-> Control <-[:AGAINST]- Finding <-[:RAISED_BY]- Risk` chain with `residualRating` Critical/High, AI-triggered via a new `:AgentProposed` node created since the task's `lastTriggeredAt`.

**24 tasks** (legacy enterprise pipeline, unlabeled, across 7 incidents) **+ 60 tasks** (`TSK-0001`–`TSK-0060`, `:Catalog` label, from `09_Task_Master` — kept thin per `entity-alignment.md`'s warning not to ingest that 39-column rollup as-is) — same dual-origin coexistence pattern as `Regulation`/`Control`. Plus signal-driven `TSK-SIG-*` rows, unlabeled, created ad hoc.

---

### `CAPA`
Corrective and preventive actions triggered by findings.

| Property | Type | Example |
|---|---|---|
| id | string | `CAPA-001-01` |
| name | string | `Renew AMC` |
| owner | string | (person) |
| dueDate | datetime | |
| findingId | string | FK to Finding |
| status | string | `closed` |
| triggerCondition | string | the breach/exceedance condition that raised this CAPA, e.g. `Effluent BOD exceeds CTO-prescribed limit` (2026-10-03, schema only, no data yet) |
| deviationApprovedBy | string | set when a CAPA can't close by its `dueDate` and an extension is approved — the approver's `Person.id`; null otherwise (2026-10-03, schema only, no data yet) |
| deviationDueBy | datetime | the new, extended deadline agreed for the approved exception (2026-10-04, schema only, no data yet — `domain-extension.md` §8.3's `Deviation` resolution, completing WINAIM's "approved exception when a CAPA can't close on time" shape as `CAPA` fields rather than a new node) |
| deviationReason | string | why the original `dueDate` couldn't be met (2026-10-04, schema only, no data yet) |

**20 CAPAs** across 7 incidents.

---

### `Verification`
Confirmation that a CAPA was executed and effective.

| Property | Type | Example |
|---|---|---|
| id | string | `VER-001-01` |
| name | string | `Detector tested successfully` |
| outcome | string | (description) |
| verifiedAt | datetime | |
| verifiedBy | string | (person) |
| capaId | string | FK to CAPA |
| status | string | `closed` |

**13 verifications** across 7 incidents.

---

### `Schedule`
Cadence for a `Task` (`Schedule -[:APPLIES_TO]-> Task`, `:Catalog`) — corrected from the originally-declared `Schedule -> Obligation`, which was one hop too coarse: `13_Schedule_Rules` is keyed by `TaskID`, and `Task` (via its new `controlId`) already reaches `Obligation` through `Control`, so `Schedule -> Task -> Control -> Obligation` is the real, non-fabricated chain.

| Property | Type | Example |
|---|---|---|
| id | string | `SCH-TSK-0001` (synthesized, 1:1 with Task) |
| name | string | `Schedule - TSK-0001` |
| cadenceUnit | string | `hour` / `day` / `week` / `month` |
| cadenceInterval | string | `3` (e.g. Quarterly = month/3) |
| anchorDate | string | `2026-01-01` |
| taskId | string | FK to Task |

**50 schedules** (`SCH-TSK-0001`–..., `:Catalog` label), from the 50 of 60 `13_Schedule_Rules` rows where `Schedule Type = Fixed`. The other 10 (`Condition Based`/`Event Based`/`Sensor Triggered`/`Risk Triggered`/`AI Triggered`) are event-driven, not periodic — they get a `Task` but no `Schedule`, and are correctly served by the Signal→Task path (§3.3) instead.

`Frequency` (`13_Schedule_Rules`, qualitative) maps to `cadenceUnit`/`cadenceInterval` via a fixed lookup table in `cli/scripts/convert-catalog-seed.ts` (`Hourly`→hour/1, `Daily`→day/1, `Weekly`→week/1, `Fortnightly`→week/2, `Monthly`→month/1, `Quarterly`→month/3, `Half-Yearly`→month/6, `Annual`→month/12) — a direct translation of the label, not fabricated data. `anchorDate` resolves `"Week NN"` as `2026-01-01 + 7×(NN−1)` days (naive 7-day blocks, not ISO week numbering). `api/modules/catalog/repo.ts`'s `computeWindow({cadenceUnit, cadenceInterval, anchorDate}, horizonWeeks)` expands a cadence into occurrence dates (deduped — sub-day cadences like `hour` step faster than this function's day-level granularity) and backs `GET /catalog/calendar`, joined with `Task`/`Control` for the UI's 52-week calendar (`ui/src/features/calendar/calendar.tsx`).

---

### `Assignment` — designed, not yet active
Binds a `Task` (or a future non-Task action) to the `Actor` executing it, carrying the autonomy level for *that specific piece of work* — per `foundation.md` §2: "the autonomy level is a property of the assignment, not of the platform." No seed data, no live write path. Modeled as its own node rather than a bare edge property so a re-leveling is a new, superseding `Assignment` — consistent with the platform's append-and-supersede rule — instead of an overwrite with no history.

| Property | Type | Example |
|---|---|---|
| id | string | `ASG-TSK-0001` |
| autonomyLevel | int | `0`–`4` |
| assignedAt | datetime | |
| supersededBy | string | self-referential — a re-leveled assignment is superseded, never overwritten |

No CSV feed. `Decision.autonomyLevel` (Intelligence Graph, live) is a different thing and stays as-is: it records what level *one proposal* was made at. `Assignment` would be the standing policy a `Task`/workflow is currently held at — the thing autonomy elevation (`foundation.md` §3) and cutover (§0, "reassigning tasks from human actors to agent actors... at a chosen level") both need somewhere to persist, and don't have today.

### `Actor` — designed, not yet active
The polymorphic Human/Agent base `foundation.md` §2 requires ("humans and agents are the same kind of assignable actor"), the same structural idiom as `Clause`'s polymorphic parent and the `:Catalog`/`:Enterprise` dual-label. `Assignment` above targets this node, which doesn't exist yet either. Today `Person` (Operational Graph) is the only concrete human-actor node; nothing plays the `:Agent` role — `agents/registry.ts` looks agent families up by string key, not as graph nodes (`architecture.md`'s target Agent Registry names this same gap).

| Property | Type | Example |
|---|---|---|
| id | string | `PER-PRIYA_NAIR` (`:Human`) / `AGT-CONTROL-INTELLIGENCE` (`:Agent`) |
| kind | string | `Human` \| `Agent` — the dual-label discriminator |

No CSV feed.

---

## Operational Graph

### `Incident`
The central operational node. Represents an audit-triggered compliance incident, capturing the full context: what happened, where, which asset, which vendor, who responded.

| Property | Type | Example |
|---|---|---|
| id | string | `INC-001` |
| name | string | `Quarterly EHS Audit` |
| auditType | string | `Quarterly EHS Audit` |
| scheduleType | string | `Planned` / `Adhoc` |
| planningTime | datetime | `2026-05-03 12:00` |
| auditTime | datetime | `2026-05-03 17:00` |
| incidentTime | datetime | `2026-05-03 17:36` |
| scope | string | `Warehouse Zone B | Fire Safety | Insurance Compliance` |
| businessUnit | string | `Facility & EHS` |
| escalationPath | string | `Facility Engineer → EHS Head → ...` |
| capturedBy | string | `Priya Nair - QA Executive` |
| reviewedBy | string | `Karthik Iyer - Corporate EHS` |
| closure | string | `Closed after verification` |
| dashboardMetrics | string | `Fire Safety Compliance Score | Vendor Risk Score` |
| continuousMonitoring | string | `AI AMC expiry prediction | Fire sensor anomaly detection` |
| likelihood | int | `4` |
| severity | int | `5` |
| residualRisk | int | `18` |
| riskRating | string | `Critical` |
| facilityId | string | `FAC-1002` |
| assetId | string | `FSD-BLR-WH-B-447` |
| vendorId | string | `VND-2002` |
| status | string | `closed` |

**7 incidents** in seed data.

**`escalationPath` stays free text — but a partial structured chain now sits alongside it (2026-09-22):** `cli/scripts/generate-escalation-seed.ts` splits each `escalationPath` on `→` and maps each segment through the same title→role lookup `HAS_ROLE` uses (`cli/scripts/lib/title-role-map.ts`'s `ESCALATION_TITLE_TO_ROLE`), writing `Incident -[:ESCALATES_TO {order}]-> Role` (see Appendix B) for the hops that resolve. `order` is the segment's original 1-based position in the free-text chain, never renumbered — a gap in the sequence (e.g. orders 1, 2, 4 with no 3) is itself the documented signal of an unmapped hop (titles like `Plant Head`, `CIO`, `IT Security Lead` have no equivalent among the 16 seeded warehouse/logistics Roles), not a silent omission. The original investigation's finding — that the two vocabularies don't fully align — still holds; this closes the gap partially and honestly rather than forcing 100% coverage.

---

### `Facility`
The compliance-bearing physical unit — the thing that gets inspected, audited, and licensed. Chosen over a separate `Location` node type (design decision): finer-grained physical position (site/building/zone/room) is modeled as attributes on `Facility`/`Asset`, not as additional node types — geography alone has no regulatory standing, `Facility` does.

| Property | Type | Example |
|---|---|---|
| id | string | `FAC-1002`, `LOC-001` |
| name | string | `FAC-1002`, `Bengaluru Industrial & Logistics Park` |
| businessUnit | string | `Facility & EHS` (enterprise-pipeline rows only) |
| region | string | |
| company | string | `Vantage Industrial Parks & Logistics REIT` (`:Enterprise` rows only) |
| status | string | `active` |
| facilityType | string | `hospitality` / `healthcare` / `commercial` / `industrial` — drives which CPCB obligation set applies (e.g. `BMW_RULES_2016` for `healthcare` only) (2026-10-03, schema only, no data yet) |

**7 facilities** (`FAC-1002`–`FAC-1008`, enterprise pipeline, unlabeled) **+ 20 facilities** (`LOC-001`–`LOC-020`, `:Enterprise` label, deduped to Site granularity from `11_Spatial_Mapping`'s 100 rows by `cli/scripts/convert-enterprise-seed.ts`).

---

### `Asset`
Equipment, systems, or infrastructure involved in the incident.

| Property | Type | Example |
|---|---|---|
| id | string | `FSD-BLR-WH-B-447`, `AST-001` |
| name | string | `Honeywell NOTIFIER Smoke Detector` |
| assetType | string | `equipment`; controlled vocabulary extended 2026-10-04 (`domain-extension.md` §8.3) with `hazardous-material-store`, `fire-alarm-panel`, `sprinkler-system`, `fire-hydrant-system`, `fire-pump` — WINAIM's `HazardousMaterialStore`/`FireSafetySystem` resolved onto this property rather than new node types, same precedent §7.4(b) used for Asset subtyping. No seed data for these values yet |
| owner | string | `Facility & EHS` (enterprise-pipeline rows only) |
| facilityId | string | `FAC-1002`, `LOC-001` — FK to Facility |
| vendorId | string | `VND-2002` (enterprise-pipeline rows only) |
| category | string | `Fire Suppression` (`:Enterprise` rows only) |
| complianceAreaId | string | `CA-002` (`:Enterprise` rows only) — FK to ComplianceArea, mapped from `category` via a manual, name/description-backed table in `convert-enterprise-seed.ts`. `Security`-category assets (2 of 31) have no mapping — no ComplianceArea in the source data corresponds to it; left blank on purpose, not guessed. |
| status | string | `active` |

**`buildingId`/`zoneId`/`roomId` retired 2026-11-15** (Tenant Blueprint Graph, below) — location granularity below `Facility` is now real `Building`/`Floor`/`Area` nodes, reachable from `Asset` by walking `BELONGS_TO` up the blueprint-driven instance tree, not flattened string properties on `Asset` itself. `Asset`'s own identity (`id`, `code`, `name`, `category`, `assetType`) and its `LOCATED_AT -> Facility` edge are unchanged.

**7 assets** (enterprise pipeline, unlabeled):
| ID | Name | Facility |
|---|---|---|
| FSD-BLR-WH-B-447 | Honeywell NOTIFIER Smoke Detector | FAC-1002 |
| BIO-RCT-2209 | Sartorius Biostat STR 2000L | FAC-1003 |
| CIP-MOGA-884 | GEA CIP Cleaning System | FAC-1004 |
| RO-HYD-1102 | Veolia RO Water Treatment System | FAC-1005 |
| DRN-PKG-221 | Drainage System - Packaging Hall | FAC-1006 |
| WT-ANAND-778 | Mettler Toledo ICS685 Scale | FAC-1007 |
| IOT-CHN-992 | Cisco Industrial IoT Gateway | FAC-1008 |

**Plus 31 assets** (`AST-001`–`AST-031`, `:Enterprise` label, from `19_Asset_Equipment_Master`) — a second, non-colliding ID space, each carrying a real `LOCATED_AT` edge to its `:Enterprise`-labeled `Facility`.

**Note:** `facilityId` existed in the enterprise pipeline's `assets.csv` since the original seed but was never wired to a relationship — `LOCATED_AT` was undeclared in `v2.ts` until Enterprise Context added it, so the 7 original assets also emit `LOCATED_AT` edges to their (unlabeled) `Facility` on every `./ingest.sh` run, no new data required.

---

### `Organization`
Enterprise org unit (`:Enterprise`) — a Company/BusinessUnit/Department combination that a `Role` belongs to.

| Property | Type | Example |
|---|---|---|
| id | string | `ORG-VANTAGE_INDUSTRIAL_PARKS_LOGISTICS_REIT__EHS__SAFETY` |
| name | string | `EHS - Safety` |
| company | string | `Vantage Industrial Parks & Logistics REIT` |

**12 organizations**, deduped by Company/BusinessUnit/Department from `10_Organization_Mapping`'s 16 rows.

---

### `Role`
A job function within an `Organization` (`:Enterprise`).

| Property | Type | Example |
|---|---|---|
| id | string | `ROLE-004` |
| name | string | `EHS Manager (Regional)` |
| businessUnit | string | `EHS` |
| department | string | `Safety` |
| approvalAuthority | string | `Y` / `N` |
| organizationId | string | FK to Organization |

**16 roles**, 1:1 from `18_Roles_Master`.

---

### `Person`
Named individual, extracted from free-text name fields already present across the legacy 7-incident dataset (`Incident.capturedBy`/`reviewedBy`, `CAPA.owner`, `Verification.verifiedBy`, `Risk.owner`, `Task.owner`) rather than a dedicated identity source, which still doesn't exist in either seed dataset.

| Property | Type | Example |
|---|---|---|
| id | string | `PER-PRIYA_NAIR` |
| name | string | `Priya Nair` |
| roleTitle | string | `QA Executive` — parsed from the free-text `"Name - Title"` shape |
| email | string | *(blank — no real email data exists in either source; left empty rather than fabricated)* |
| roleId | string | *(blank — see below)* |
| status | string | `active` |

**7 people**, one per distinct name across the free-text fields above.

**`roleId` / `HAS_ROLE` now resolves for 6 of 7 people (2026-09-22)** — `cli/scripts/lib/title-role-map.ts`'s `TITLE_TO_ROLE` maps each real job title (`Corporate EHS`, `QA Director`, `Facility Engineer`, `Compliance Manager`, `Operations Director`, `Compliance Lead`) to the nearest functional-domain equivalent among the 16 seeded `Role` rows (department/business-unit equivalence, not string similarity — e.g. `Corporate EHS → EHS Manager (Regional)`), each justified inline. `QA Executive` has no defensible equivalent and stays unmapped — `HAS_ROLE` correctly doesn't fire for that one row, same fail-soft discipline as any other documented-absence gap; `roleTitle` preserves the real text regardless.

**`WORKS_AT` is many-valued, not a single "home facility"**: every one of the 7 people appears at 2–4 different facilities with exactly equal frequency in the source data (verified — no facility is visited more than once per person), so there is no real signal for a single "home base." Modeled as a many-valued edge (`cli/feeds/csv/edges/person_facility.csv`) instead of forcing an arbitrary single pick via the embedded `facilityId` FK column (left blank in `people.csv` for the same reason `roleId` is).

---

### `Vendor`
Third-party suppliers of assets or services involved in incidents.

| Property | Type | Example |
|---|---|---|
| id | string | `VND-2002` |
| name | string | `VND-2002` |
| contactName | string | `Priya Nair - QA Executive` |
| riskTier | string | `medium` |
| status | string | `active` |

**7 vendors:** VND-2002 through VND-2008.

**Plus 12 vendors (`VEN-001`–`VEN-012`, `:Enterprise` label, from `20_Vendor_Master`)** — a second, non-colliding ID space, same dual-origin pattern as `Regulation`/`Control`/`Facility`/`Asset`. Only `id`/`name` populated for this batch — `riskTier`/`contactEmail` stay blank (source has no such fields), same treatment as `Person.email`.

---

### `Contract`
A vendor service agreement (AMC/SLA) — kept as its own node rather than fields on `Vendor`, since AMC start/expiry and SLA are contract-lifecycle facts (a vendor can hold multiple contracts/renewals over time), not vendor-identity facts. Sits in the Operational graph, not Knowledge — despite `foundation.md`'s L1 JTBD layer naming "Contracts" as a Knowledge-layer capability, its only real relationships are to `Vendor`/`Facility`/`Role`, all Operational-graph nodes; §2.3 already establishes that a JTBD-layer name doesn't force its backing node into the matching sub-graph (`Control` is the existing precedent).

| Property | Type | Example |
|---|---|---|
| id | string | `AMC-FS-IND-2026-01` (reuses the real `Contract Reference` value — already a unique natural key, not synthesized) |
| name | string | `Fire Suppression AMC (Hydrant/Sprinkler/Pump)` (= `serviceType`) |
| serviceType | string | `Fire Suppression AMC (Hydrant/Sprinkler/Pump)` |
| slaResponseTime | string | `4 hours (critical fault)` |
| amcStartDate | string | `2026-01-01` |
| amcExpiryDate | string | `2027-12-31` |
| vendorId | string | `VEN-001` — FK to Vendor |
| coordinatorRoleId | string | `ROLE-016` — FK to Role |
| effectiveFrom | datetime | set at creation (2026-09-22) |
| supersededBy | string | self-referential — see below |

**Append-and-supersede, same discipline as `Regulation` (2026-09-22):** a Contract's terms are never mutated in place. `POST /enterprise/contracts` (`api/modules/enterprise/repo.ts`'s `proposeContractChange`) never writes a Contract directly — it creates a `pending` `Decision {type: 'contract-proposal', origin: 'human'}`. Approving it (`api/modules/intelligence/repo.ts`'s `contract-proposal` branch) creates a **new** `Contract:HumanProposed` node (fresh id `CTR-{decisionId}`) carrying the proposed terms; if the proposal named a `priorContractId` (an amendment/renewal), the *only* write to the prior node is `SET prior.supersededBy = ctr.id` — its `serviceType`/SLA/AMC dates are never touched, forever. See `ui/src/features/enterprise/contracts.tsx`'s proposal form.

**12 contracts**, 1:1 from `20_Vendor_Master`. `Sites Covered` (`"India Sites (LOC-001 to LOC-010)"` / `"UK Sites (LOC-011 to LOC-020)"` / `"All Sites (LOC-001 to LOC-020)"` — exactly 3 regular patterns across all 12 rows) is expanded via a mechanical regex range parse into real `COVERS -> Facility` edges against the 20 `:Enterprise` Facility rows already seeded in Phase 2 — not a guess, since the pattern is 100% regular and the `LOC-` ids already exist. **Explicitly not done**: no `Contract -> Control` link — `serviceType` free text plausibly relates to specific Controls, but there's no clean FK for it in the source data, same discipline as the unmapped `Security`-category assets. A separate, unrelated concept surfaced during this work — `InsuranceClause` (`21_Insurance_Risk_Clauses`, 15 rows) — was explicitly kept out of scope; it belongs in the Assurance graph as a warranty/attestation instrument linked to `Risk`/`Control`, not here.

---

### `Warranty`
A manufacturer/vendor warranty covering an `Asset` — sibling to `Contract` (`domain-extension.md` §7.4(d)): same Operational-graph home, same append-and-supersede discipline, same Decision-gated propose/approve shape. Kept as its own node rather than fields on `Asset`, for the same reason `Contract` is kept off `Vendor`: coverage terms and dates are warranty-lifecycle facts, and an Asset can hold more than one warranty over its life (replacement, extension).

| Property | Type | Example |
|---|---|---|
| id | string | `WAR-{decisionId}` |
| name | string | `Pump parts and labour - Access Control System` (= `coverageTerms + ' - ' + asset.name`) |
| coverageTerms | string | `Pump parts and labour` |
| startDate | string | `2026-10-04` |
| expiryDate | string | `2028-10-04` |
| assetId | string | FK to Asset |
| vendorId | string | FK to Vendor |
| effectiveFrom | datetime | set at creation |
| supersededBy | string | self-referential — see below |

**Append-and-supersede, same discipline as `Contract` (2026-10-04):** a Warranty's terms are never mutated in place. `POST /enterprise/warranties` (`api/modules/enterprise/repo.ts`'s `proposeWarrantyChange`) never writes a Warranty directly — it creates a `pending` `Decision {type: 'warranty-proposal', origin: 'human'}`. Approving it (`api/modules/intelligence/repo.ts`'s `warranty-proposal` branch) creates a **new** `Warranty:HumanProposed` node (fresh id `WAR-{decisionId}`) carrying the proposed terms; if the proposal named a `priorWarrantyId` (a renewal), the *only* write to the prior node is `SET prior.supersededBy = w.id` — its `coverageTerms`/dates are never touched, forever.

**`COVERS -> Asset` / `WITH_VENDOR -> Vendor`** — reuses both relationship names exactly as decided: `COVERS` already used for `Contract`/`Permit -> Facility` and `AssuranceStatement -> Regulation`/`Blueprint -> Role,Asset`, safe under the same `(relType, sourceLabel, targetLabel)` grouping; `WITH_VENDOR` is `Contract`'s exact edge for the same real-world relationship.

**Zero seed data, live-write-only** — same as `Contract`'s `:HumanProposed` path, `Permit`, `Hazard`. No CSV feed, no `CREATE CONSTRAINT`. No UI yet — same state `Permit`/`Hazard`/`HazardAssessment`/`EmergencyPlan` have been in since their own schemas landed. Verified live 2026-10-04: proposed and approved `WAR-DEC-WARRANTY-1791113667827` against real seeded `AST-029`/`VEN-002`, confirmed `COVERS`/`WITH_VENDOR` via direct Cypher; a rejected second proposal left no orphan node.

---

### `Permit`
A regulatory instrument the enterprise holds — Consent, Authorization, NOC, Registration, Permit, or License in CPCB/WINAIM vocabulary, collapsed into **one node type with an `instrumentType` discriminator**, the same pattern as `Control.controlType`, rather than six node labels (`grc_registry_model_explorer.html`'s registry meta-model names six distinct concepts; Vyra deliberately doesn't mirror that 1:1). Decision-gated, mirroring `Contract`/`Warranty` exactly: a proposal writes only a `pending Decision {type: 'permit-proposal'}` — one type regardless of `instrumentType`, since the six WINAIM concepts are already collapsed onto one node — the real `Permit` node is created only on approval.

| Property | Type | Example |
|---|---|---|
| id | string | `PMT-{decisionId}` |
| name | string | `consent - Bengaluru Industrial & Logistics Park` (= `instrumentType + ' - ' + facility.name`) |
| instrumentType | string | `consent` \| `authorization` \| `noc` \| `registration` \| `permit` \| `license` |
| authorityId | string | FK to `Authority` (e.g. SPCB, CGWA) |
| facilityId | string | the `Facility` this instrument is scoped to, where the instrument covers a whole site (e.g. Fire NOC) — see `COVERS` below |
| issuedDate / expiryDate | string | renewal tracking |
| renewalWindowDays | int | lead-time before `expiryDate` at which renewal filing should start |
| effectiveFrom | datetime | set at creation |
| supersededBy | string | self-referential — see below |

**Append-and-supersede, same discipline as `Contract`/`Warranty` (2026-10-04):** a Permit's terms are never mutated in place. `POST /enterprise/permits` (`api/modules/enterprise/repo.ts`'s `proposePermitChange`) never writes a Permit directly — it creates a `pending` `Decision {type: 'permit-proposal', origin: 'human'}`. Approving it (`api/modules/intelligence/repo.ts`'s `permit-proposal` branch) creates a **new** `Permit:HumanProposed` node (fresh id `PMT-{decisionId}`) carrying the proposed terms; if the proposal named a `priorPermitId` (a renewal), the *only* write to the prior node is `SET prior.supersededBy = p.id` — its `instrumentType`/dates are never touched, forever.

**`ISSUED_BY -> Authority`** reuses the name already used for `Regulation -> Authority` — the first reuse of `Authority` outside the Knowledge graph, deliberate: same real-world regulatory body, not a new concept. **`COVERS -> Facility`** reuses `Contract`/`Warranty`'s site-scope idiom.

**`Asset -[:COVERED_BY_CONSENT]-> Permit`** — **required, not optional** (Appendix B, Operational Graph): the edge that lets a Permit renewal or amendment identify which Assets it covers. Without it, "which assets does this consent's amendment affect" has no answer. A single Asset may be covered by more than one Permit (e.g. a DG Set under both an Air-Act consent and an HWM authorization for its used-oil handling) — many-valued, written live, not CSV-driven. Validated non-empty at proposal time (`api/modules/enterprise/spec.ts`'s `isValidPermitProposal`). Note the direction: unlike `ISSUED_BY`/`COVERS` above, this edge originates from the covered `Asset`, not from the `Permit` — the edge a renewal needs to traverse runs *from* the thing being covered.

**Zero seed data, live-write-only** — same as `Contract`'s `:HumanProposed` path, `Warranty`, `Hazard`. No CSV feed, no `CREATE CONSTRAINT`. No UI yet — same state `Warranty`/`Hazard`/`HazardAssessment`/`EmergencyPlan` have been in since their own schemas landed. Verified live 2026-10-04: proposed and approved `PMT-DEC-PERMIT-1791114274557` against real seeded `AUTH-012`/`LOC-001`/`AST-029`, confirmed `ISSUED_BY`/`COVERS`/`COVERED_BY_CONSENT` via direct Cypher; a rejected second proposal left no orphan node.

---

### `Signal`
A live operational event against an `Asset` — the first node type written entirely outside the CLI pipeline.

| Property | Type | Example |
|---|---|---|
| id | string | `SIG-TEST-001` (caller-supplied) |
| name | string | defaults to `id` if not supplied |
| type | string | `fire-alarm-trip` |
| source | string | `'UNKNOWN'` if not supplied |
| timestamp | string | ISO string, defaults to write-time |
| payload | string | free text, defaults to `''` |
| assetId | string | FK to Asset |
| raisedBy | string | FK to Person — **required** (2026-09-22); `api/modules/operational/spec.ts` rejects a Signal with no `raisedBy` rather than defaulting to `'UNKNOWN'` the way `source` does, since an unattributed signal is a materially weaker audit record than an unattributed source string |
| status | string | `new` |

No CSV feed — written live by the events sink when a signal arrives. See §3.3.

**`RAISED_BY` reuses `Person`, not the designed-but-not-active `Actor`** (see `Actor` above) — building the polymorphic Human/Agent node for this one edge would be scope creep against YAGNI; `Person` is the only concrete, live human-actor node today. Revisit once `Actor` has real infrastructure.

---

### `Hazard`
An identified source of potential harm (fire, chemical, electrical, structural) — `domain-extension.md` §8.4(a), decided and built 2026-10-04 from the Fire/Hazard cluster in `grc_registry_model_explorer.html`. `hazardType` is a discriminator on this one node type, same idiom as `Permit.instrumentType`/`Control.docType`, rather than a label per hazard class.

| Property | Type | Example |
|---|---|---|
| id | string | `HAZ-{decisionId}` |
| name | string | `LPG Storage` |
| hazardType | string | `fire` \| `chemical` \| `electrical` \| `structural` |
| description | string | free text |
| facilityId | string | FK to `Facility` |
| assetId | string | optional FK to `Asset`, when the hazard is tied to a specific asset rather than just a site |
| status | string | `active` |

**`Hazard -[:LOCATED_AT]-> Facility`, optionally also `-> Asset`** — reuses `LOCATED_AT` (already `Asset → Facility`), safe under the established `(relType, sourceLabel, targetLabel)` grouping.

**Zero seed data, live-write-only** — same as `Permit`/`Contract`/`CutoverCriterion`/`Blueprint`. `POST /onboarding/hazards` → pending `Decision {type: 'hazard-proposal'}` → `POST /intelligence/decisions/:id/approve` (`api/modules/intelligence/repo.ts`'s `hazard-proposal` branch) creates the node. No CSV feed, no `CREATE CONSTRAINT`. Verified live 2026-10-04: proposed and approved `HAZ-DEC-HAZARD-1791087205703` against `FAC-1002`, confirmed `LOCATED_AT`/`RESULTED_IN` via direct Cypher; a rejected proposal left no `Hazard` node.

### `HazardAssessment`
A HIRA (Hazard Identification & Risk Assessment) record — the proactive counterpart to `RCA` below (`RCA` only exists after a `Finding`; `HazardAssessment` exists before anything goes wrong). `domain-extension.md` §8.4(b).

| Property | Type | Example |
|---|---|---|
| id | string | `HSA-{decisionId}` |
| name | string | `HIRA-2026-014` |
| hazardId | string | FK to `Hazard` |
| likelihood | int | `1`–`5` |
| severity | int | `1`–`5` |
| score | int | `likelihood × severity`, computed server-side at approval time — never trusted as arithmetic from the proposer, same discipline as `Risk.inherentScore` |
| rating | string | `Low` / `Medium` / `High` / `Critical` |
| assessedAt | datetime | |
| status | string | `completed` |

**`Hazard -[:ASSESSED_BY]-> HazardAssessment`** — new relationship, mirroring `Finding -[:ANALYSED_BY]-> RCA`'s exact direction/naming convention (the subject points at its own analysis).

**Zero seed data, live-write-only.** `POST /onboarding/hazard-assessments` → pending `Decision {type: 'hazard-assessment-proposal'}` → approval (`hazard-assessment-proposal` branch) creates the node. Verified live 2026-10-04: `HSA-DEC-HAZASSESS-1791087213844` created against `HAZ-DEC-HAZARD-1791087205703` with `likelihood: 4`, `severity: 5`, `score: 20` (computed, matched).

### `EmergencyPlan`
A per-`Facility` fire/evacuation/emergency response plan. `domain-extension.md` §8.4(c).

| Property | Type | Example |
|---|---|---|
| id | string | `EMP-{decisionId}` |
| name | string | `FAC-1002 Emergency Response Plan` |
| facilityId | string | FK to `Facility` |
| drillFrequency | string | `Weekly` / `Fortnightly` / `Monthly` / `Quarterly` / `Half-Yearly` / `Annual` — same qualitative cadence vocabulary `cli/scripts/convert-catalog-seed.ts` already uses for `Schedule` |
| lastReviewedAt | datetime | |
| status | string | `active` |

**`EmergencyPlan -[:COVERS]-> Facility`** — reuses `COVERS` (already `Permit → Facility`/`Contract → Facility`/`AssuranceStatement → Regulation`/`Blueprint → Role,Asset`).

**Zero seed data, live-write-only.** `POST /onboarding/emergency-plans` → pending `Decision {type: 'emergency-plan-proposal'}` → approval creates the node. Verified live 2026-10-04: `EMP-DEC-EMERGENCYPLAN-1791087213900` created against `FAC-1002` with `drillFrequency: 'Quarterly'`.

**Not built in this slice:** a recurring Drill `Task` is not auto-generated from `drillFrequency` — `EmergencyPlan` has no CSV feed to hook a batch generator into, and no agent family targets it yet. `Task -[:VERIFIES]-> EmergencyPlan` (below, Appendix B) is schema-designed for when that lands. See `domain-extension.md` §8.5.

---

## Intelligence Graph

### `Finding`
Specific compliance gaps or failures identified during an audit.

| Property | Type | Example |
|---|---|---|
| id | string | `FND-001-01` |
| name | string | `Critical fire detector offline` |
| severity | string | `Critical` |
| detectedAt | datetime | `2026-05-03 17:36` |
| controlId | string | FK to Control |
| incidentId | string | FK to Incident |
| status | string | `closed` |

**15 findings** across 7 incidents.

**Plus `:AgentProposed` Findings (Phase 7, 2026-08-16):** created live when a human approves a `deviation-assessment` `Decision` — `id: FND-{decisionId}`, `severity: 'UNKNOWN'` (no real signal to derive one from), `-[:AGAINST]-> Control` per id on the triggering Signal's linked Task if the asset had coverage, or `-[:ABOUT]-> Signal` instead if it didn't — recording the coverage gap honestly rather than fabricating a Control link. See `Decision` above and `REVIEWED_BY`/`ABOUT` in Appendix B.

---

### `Risk`
Risk assessment derived from findings, with inherent and residual scores.

| Property | Type | Example |
|---|---|---|
| id | string | `RSK-001` |
| name | string | `Risk - Quarterly EHS Audit` |
| inherentRating | string | `Critical` |
| inherentScore | int | `18` |
| inherentLikelihood | int | `4` |
| inherentConsequence | int | `5` |
| residualRating | string | `Critical` |
| residualScore | int | `18` |
| findingId | string | FK to Finding |
| owner | string | (person) |
| status | string | `closed` |

**Risk score distribution across 7 incidents:**
| Incident | Likelihood | Severity | Residual Risk | Rating |
|---|---|---|---|---|
| INC-001 (Fire Detector) | 4 | 5 | 18 | Critical |
| INC-002 (Bioreactor) | 5 | 5 | 20 | Critical |
| INC-003 (CIP System) | 4 | 4 | 14 | High |
| INC-004 (RO Water) | 3 | 5 | 15 | High |
| INC-005 (Drainage) | 3 | 4 | 11 | Medium |
| INC-006 (Scale Calibration) | 4 | 3 | 10 | Medium |
| INC-007 (IoT Network) | 5 | 4 | 17 | High |

**Plus `:AgentProposed` Risks (Phase 8, 2026-08-16):** created live when a human approves a `risk-assessment` `Decision` — `id: RSK-{decisionId}`, `-[:RAISED_BY]-> Finding`. `inherentScore`/`residualScore` are computed deterministically at approval time (`proposedLikelihood × proposedConsequence`, never trusted from the LLM as arithmetic) — the agent's own transparent scoring convention, not a fit to the 7 legacy scores above (those come from an un-reverse-engineerable synthetic matrix: e.g. INC-001's 4×5=18, not the straight product 20). `residual == inherent` at proposal time — no CAPA has closed yet for a newly-scored Finding, so there's no mitigation to discount. Unlike `Control:AgentProposed`, **not excluded** from `getRiskRollup()` — an approved risk assessment is real current exposure, so it counts toward the L7 portfolio rollup immediately (a deliberate asymmetry with the Coverage Score exclusion, not an inconsistency — see `plan.md` Phase 8).

---

### `RCA`
Root cause analysis entries linked to findings.

| Property | Type | Example |
|---|---|---|
| id | string | `RCA-001-01` |
| name | string | `AMC renewal missed` |
| rootCause | string | (description) |
| analysedAt | datetime | |
| findingId | string | FK to Finding |
| status | string | `completed` |

**15 RCAs** across 7 incidents.

---

### `Decision`
An agent's recommendation (first real agent). Autonomy Level 1 — proposes only, never mutates the graph beyond writing this node at reasoning time. **Phase 7 (2026-08-16)** made `status` a real approve/reject gate instead of a permanent `pending` — see `REVIEWED_BY` in Appendix B and the `:AgentProposed` note under `Control`/`Finding` below for what approval writes. **Phase 8 (2026-08-16)** added two more decision types — `risk-assessment` and `assurance-package-proposal` — completing the agent roster to 4 of 4 families; see the `:AgentProposed` notes under `Risk` above and `EvidencePackage`/`Attestation`/`AssuranceStatement`/`Audit` below for what their approvals write.

| Property | Type | Example |
|---|---|---|
| id | string | `DEC-OBL-0012` |
| type | string | `control-recommendation` / `deviation-assessment` / `risk-assessment` / `assurance-package-proposal` / `contract-proposal` |
| rationale | string | the LLM's one/two-sentence recommendation |
| agentId | string | `control-intelligence-agent` |
| autonomyLevel | int | `1` |
| confidence | float | `0`–`1`, LLM-reported |
| status | string | `pending` / `approved` / `rejected` |
| decidedAt | datetime | |
| recommendedControlType | string | `policy` / `sop` / `operational-check` / `UNKNOWN` — `control-recommendation` only; the LLM's own structured answer to what `rationale` already argues for, added Phase 7 so approval doesn't have to guess it back out of free text |
| proposedLikelihood / proposedConsequence | int | `1`–`5` — `risk-assessment` only (Phase 8); the LLM's structured likelihood/consequence answer. `inherentScore`/`residualScore` are computed from these at approval time, never trusted from the LLM as arithmetic |
| proposedRating | string | `Low` / `Medium` / `High` / `Critical` — `risk-assessment` only (Phase 8); LLM-stated band, carried through as-is |
| proposedPosture | string | `Compliant` / `Compliant with open corrective action` — `assurance-package-proposal` only (Phase 8); **computed**, not LLM-decided, from the real `Incident → Finding → RCA → CAPA → Verification` chain (same rule Phase 4b's `generate-assurance-seed.ts` uses) |
| reviewedBy | string | `PER-PRIYA_NAIR` — a real seeded `Person.id`, blank if unresolved. No auth exists yet, so this is honest-but-informal: a UI picker, not a login |
| reviewedAt | datetime | set on approve/reject |
| reviewNote | string | optional, mainly for rejection reasons |
| origin | string | `agent` / `human` (2026-09-22) — `agent` for every family-generated Decision (`agents/tools/graph-write.ts`'s `writeDecision` stamps it unconditionally), `human` for `contract-proposal`. `api/modules/intelligence/repo.ts`'s `getAgreementRates()` filters to `origin = 'agent'` so a human's own proposal never pollutes an agent family's agreement-rate stat |
| proposedBy | string | `contract-proposal` only — the proposing `Person.id` |

No CSV feed — recorded live by the agent runtime when an agent reasons, by `api/modules/enterprise/repo.ts`'s `proposeContractChange` when a human proposes a contract change, and updated live by the API when a human resolves it (`POST /intelligence/decisions/:id/{approve,reject}`, Phase 7). See §3.3.

**Learning-from-overrides (2026-09-22):** `GET /intelligence/decisions/agreement-rates` computes each agent family's approved/rejected tally and rate, surfaced in `ui/src/features/intelligence/intelligence.tsx`'s Agreement Rates panel. `control-intelligence` (the one family wired so far, via `agents/tools/graph-read.ts`'s `fetchAgreementRate`) fetches its own rate once per `run()` cycle and interpolates it into the reasoning prompt; the other three families don't consume it yet.

**Multi-turn reasoning, `control-intelligence` only (2026-09-22):** `agents/runtime/index.ts`'s `reasonWithTools` is an additive sibling to `reasonWithLLM` — a bounded (`maxTurns = 3`), strictly sequential tool-calling loop the LLM can use to request one more graph read (from `agents/tools/graph-read.ts`'s `TOOL_REGISTRY` allowlist) before giving its final answer. `control-intelligence` is the one family wired to it so far, with `fetchControlsForObligation` as its one available tool; the other three families still use the original one-shot `reasonWithLLM` unchanged. Stays compatible with the single-shared-Ollama-model serialization `agents/scheduler.ts` already enforces — every extra turn is another awaited call *inside* one `reason()` invocation, never a concurrent one.

**Origin and result are both real graph edges, not string conventions (2026-08-23).** `writeDecision` (`agents/tools/graph-write.ts`) always writes `Decision -[:ABOUT]-> <triggering entity>` at creation time; approval now also writes `Decision -[:RESULTED_IN]-> <created entity>` (see `RESULTED_IN` in Appendix B). `GET /intelligence/decisions` resolves both server-side so the UI can render a real origin→reasoned→reviewed→result timeline per Decision without inferring either end from the `DEC-{originId}` / `{TYPE}-{decisionId}` id-naming convention those writes happen to follow.

---

## Assurance Graph

### `Evidence`
Artifacts collected during the incident/audit that prove compliance activities.

| Property | Type | Example |
|---|---|---|
| id | string | `EVD-001-01` |
| name | string | `Audit report` |
| type | string | `audit-artifact`; vocabulary extended 2026-10-04 (`domain-extension.md` §8.3) with `lab-report`, `safety-data-sheet`, `drill-report` — WINAIM's `LabReport`/`SafetyDataSheet`/`Drill` concepts all resolved onto this property, reached via the existing `PRODUCED_BY` edge from whatever Task required them, rather than new node types. No seed data for these values yet |
| source | string | `INC-001` |
| collectedAt | datetime | |
| taskId | string | FK to Task |
| status | string | `collected` |

**30 evidence items** across 7 incidents. Each carries a `packageId` FK (Phase 4b) into its `EvidencePackage`.

---

### `EvidencePackage`
A bundle of `Evidence` assembled for a single Incident's audit period — the unit an `Attestation` signs off on. **Synthetic, Phase 4b (2026-08-16):** script-generated 1:1 per Incident (`cli/scripts/generate-assurance-seed.ts`), not sourced from a real audit-management system — a placeholder shape for when one exists.

| Property | Type | Example |
|---|---|---|
| id | string | `EPKG-INC-001` |
| name | string | `Evidence Package - Quarterly EHS Audit` |
| period | string | `2026-Q2` — derived from `Incident.incidentTime` |
| status | string | `assembled` |

**7 evidence packages**, one per Incident.

**Plus `:AgentProposed` EvidencePackages (Phase 8, 2026-08-16):** created live when a human approves an `assurance-package-proposal` `Decision` — same `EPKG-{incidentId}` id shape as the synthetic batch (this is 1:1 with the Incident, not the proposal event), but the `:AgentProposed` label distinguishes a live-approved package from Phase 4b's unlabeled synthetic one, so there's no id collision. Bundles whatever `Evidence` was still unbundled at proposal time via `PART_OF`.

---

### `Attestation`
A named individual's formal sign-off that an `EvidencePackage` is complete and accurate. **Synthetic, Phase 4b:** `attestedBy` reuses the real `Incident.reviewedBy` value already on the incident record (not invented); `attestedAt` = `Incident.incidentTime` + 3 days.

| Property | Type | Example |
|---|---|---|
| id | string | `ATT-INC-001` |
| name | string | `Attestation - Quarterly EHS Audit` |
| attestedBy | string | `Karthik Iyer - Corporate EHS` |
| attestedAt | datetime | |
| packageId | string | FK to EvidencePackage |
| status | string | `attested` |

**7 attestations**, one per EvidencePackage.

**Plus `:AgentProposed` Attestations (Phase 8, 2026-08-16):** created live on `assurance-package-proposal` approval — `attestedBy` is the human reviewer who approved it (a real seeded `Person.id`, same attribution mechanism as `Decision.reviewedBy`), not a value promoted from `Incident` like the synthetic batch.

---

### `AssuranceStatement`
The auditor-facing posture statement derived from an `Attestation` — what Audit-Ready Export actually exports. **Synthetic, Phase 4b:** `scope` reuses `Incident.scope`; `posture` is **computed, not asserted** — walked live from the real CAPA-closure chain (`Incident -[:HAS_FINDING]-> Finding -[:ANALYSED_BY]-> RCA -[:REQUIRES_CAPA]-> CAPA -[:CLOSES]<- Verification`): `"Compliant"` only if every CAPA reachable from the incident has a Verification, else `"Compliant with open corrective action"`. All 7 incidents resolve to the latter — each has 2–4 CAPAs but only 1 Verification apiece in the underlying seed data, a real (if coincidental) gap the computation surfaces rather than hides.

| Property | Type | Example |
|---|---|---|
| id | string | `ASM-INC-001` |
| name | string | `Assurance Statement - Quarterly EHS Audit` |
| scope | string | `Warehouse Zone B \| Fire Safety \| Insurance Compliance` |
| posture | string | `Compliant with open corrective action` |
| generatedAt | datetime | |
| attestationId | string | FK to Attestation |
| status | string | `issued` |

**7 assurance statements**, one per Attestation.

**Plus `:AgentProposed` AssuranceStatements (Phase 8, 2026-08-16):** created live on `assurance-package-proposal` approval — `posture` is copied from the Decision's `proposedPosture`, which was itself computed live off the graph by `assurance-intelligence` at observe time using the identical rule described above, not re-derived at approval time.

---

### `Audit`
The formal audit engagement an `AssuranceStatement` is prepared for. **Synthetic, Phase 4b:** promoted 1:1 from the audit metadata already sitting unused on `Incident` (`auditType`, `incidentTime`, `reviewedBy`) — `Incident` itself models "an audit-triggered compliance incident," so `Audit` is that same engagement made a first-class node rather than a free-text field.

| Property | Type | Example |
|---|---|---|
| id | string | `AUD-INC-001` |
| name | string | `Quarterly EHS Audit` |
| type | string | `Incident.auditType` |
| period | string | `2026-Q2` |
| auditor | string | `Incident.reviewedBy` |
| status | string | `closed` |

**7 audits**, one per Incident.

**Plus `:AgentProposed` Audits (Phase 8, 2026-08-16):** created live on `assurance-package-proposal` approval — same promoted-from-`Incident` shape as the synthetic batch, computed at approval time from the same `Incident` fields. Also introduces the first API-side (not batch-script) `quarterOf()` derivation for `period`, ported from `generate-assurance-seed.ts`'s `quarterOf()`.

Together, Phase 8's `assurance-intelligence` agent means the Audit-Ready Export chain is no longer *only* synthetic — new Incidents (or any existing Incident that gains new unbundled Evidence) get this chain proposed live and human-approved, going through `cli/scripts/generate-assurance-seed.ts` only for the original 7-incident historical batch, which the script still owns unchanged. `origin: 'agent-proposed' | 'synthetic'`, derived from `labels(n)`, is exposed on all four `GET /assurance/*` list endpoints so the UI can tell them apart.

---

### `ReportSubmission`
The tenant's actual per-period filing event against a `Report` requirement (Knowledge Graph, above) — e.g. "Form V filed to SPCB for FY26, acknowledged." Distinct from `Report` itself, which is the recurring catalog-defined requirement every tenant with that obligation shares. `track.md` Gap #20, built live 2026-10-04.

| Property | Type | Example |
|---|---|---|
| id | string | `RPTSUB-{decisionId}` |
| reportId | string | FK to `Report` |
| authorityId | string | FK to `Authority` — the filing recipient, which can differ from the regulation's own `ISSUED_BY` authority (e.g. CGWA receives a groundwater report under a Water Act obligation administered by SPCB) |
| periodCovered | string | `FY26`, `2026-Q3` |
| submittedAt | datetime | |
| acknowledgedAt | datetime | null until the regulator confirms receipt — closes the filing loop |

**Zero seed data, live-write-only** — same as `Contract`/`Blueprint`/`Hazard`. `POST /catalog/report-submissions` → pending `Decision {type: 'report-submission-proposal'}` → `POST /intelligence/decisions/:id/approve` (`api/modules/intelligence/repo.ts`'s `report-submission-proposal` branch) creates the node with real `FILED_AGAINST`/`SUBMITTED_TO` edges. `acknowledgedAt` is set separately via `PATCH /catalog/report-submissions/:id/acknowledge` — a **direct write with no Decision gate**, same shape as `PATCH /execution/tasks/:id`: acknowledgment is an external fact received from the regulator, not an internal reasoning output to ratify. Verified live 2026-10-04: proposed and approved `RPTSUB-DEC-REPORTSUB-1791088580768` against `RPT-CPCB-01`/`AUTH-010`, then acknowledged it; a rejected proposal left no orphan node.

---

## Tenant Blueprint Graph

**Not to be confused with the Onboarding Graph's `Blueprint` node** (below, per-facility org/role/asset ratification) — unrelated concept, a deliberately distinct name. Also not to be confused with `Organization` (above, American spelling — a Company/BusinessUnit/Department combo that `Role` belongs to) or the free-text `businessUnit` string already on `Facility`/`Role` — **`Organisation`/`BusinessUnit` here are new, British-spelled, deliberately distinct node labels** describing the physical/corporate portfolio tree, not the HR org-unit grouping `Role` uses.

Generic, per-tenant, user-editable metadata that replaces a hardcoded CSV shape for the structure-upload asset register. A tenant's `TenantBlueprint` declares an ordered chain of `Level`s (e.g. `Organisation → BusinessUnit → Facility → Building → Floor → Area → Asset`), each carrying one or more `Property` definitions. A `Level` has no ingestKey of its own — just a `name` — the Neo4j label the Ingester creates at that depth is derived straight from it (`labelFromName`, `lib/blueprint/ingest-key.ts`: strip non-alphanumerics, PascalCase each word, e.g. "Business Unit" → `BusinessUnit`). `Property.ingestKey` is still the literal CSV column header for that property — `Property` carries the only ingestKey in this model. Seeded with the standard 7-level default at tenant provisioning (`api/modules/tenants/repo.ts`'s `provisionTenant`), then freely editable — greenfield, no live tenant data yet, so no append-and-supersede/versioning requirement.

A `Level`'s `id` is derived from its resolved label too (`LVL-<label>`), so editing `name` in a way that changes the resolved label is a rename under the hood (new node, Properties and chain position carried over, old node dropped) — transparent to callers, but worth knowing if you're querying `Level` by id directly. Renaming a Level that currently resolves to the reserved `Facility`/`Asset` label *away* from it is blocked (`api/modules/blueprint/spec.ts`'s `isValidLevelNameChange`); cosmetic edits that don't change the resolved label (casing, whitespace) are still allowed.

### `TenantBlueprint`
Singleton per tenant database.

| Property | Type | Example |
|---|---|---|
| id | string | always `default` |
| createdAt | datetime | set on first `MERGE` |

### `Level`
One node per depth in the hierarchy chain.

| Property | Type | Example |
|---|---|---|
| id | string | `LVL-Facility` — derived from the resolved label (`labelFromName(name)`), not a separate ingestKey |
| name | string | `Facility` — also what drives the Neo4j label the Ingester writes at this depth |
| alias | string | `Site` — the display name shown to users; the underlying label/identity stays whatever `name` resolves to (`Facility`), so every other module's existing edges (`Permit`/`Contract`/`Signal` → `Facility`) keep working untouched |
| description | string | free text |
| order | int | 0-based depth, also the `NEXT` chain's traversal order |
| createdAt | datetime | `ON CREATE SET`, via `datetime()` |

### `Property`
One or more per `Level`.

| Property | Type | Example |
|---|---|---|
| id | string | `PROP-SITE_CODE` |
| name | string | `Site Code` |
| ingestKey | string | `SITE_CODE` — literally the CSV column header |
| description | string | free text |
| dataType | string | `STRING` \| `NUMBER` \| `DECIMAL` — default `STRING`. Declarative only in this pass: the Ingester does not coerce or validate a cell's value against it yet |
| defaultValue | string | applied by the Ingester when a row's cell for this property is blank and the property isn't `required` |
| required | boolean | default `false`. The Ingester throws (fails the whole upload, not just the row) if a row has no value and no `defaultValue` for a `required` property |
| createdAt | datetime | `ON CREATE SET`, via `datetime()` |

**Default 7-level seed** (`Level.name` → resolved label → `Property.ingestKey`s):
| Level `name` (`alias`) | Resolved label | Properties |
|---|---|---|
| Organisation | `Organisation` | `ORGANISATION_NAME` |
| Business Unit | `BusinessUnit` | `BUSINESS_UNIT_NAME` |
| Facility (**Site**) | `Facility` | `SITE_CODE`, `SITE_NAME` |
| Building | `Building` | `BUILDING_NAME` |
| Floor | `Floor` | `FLOOR_NAME` |
| Area | `Area` | `AREA_NAME` |
| Asset | `Asset` | `ASSET_CODE`, `ASSET_NAME`, `ASSET_CATEGORY`, `ASSET_TYPE` |

`Facility`'s and `Asset`'s properties above are **reserved** — the Ingester feeds them into the existing static `compile(v2, 'Facility'|'Asset', ...)` path (`cli/semantic-contract/contracts/v2.ts`) rather than the five dynamic Levels' generic node-construction path, since those two node types already have other live consumers. Any *extra* custom property added to the `Facility`/`Asset` Levels beyond this reserved set is parsed from the CSV and merged back onto the compiled node after `compile()` runs (`structure-sync.ts`'s `extraPropsByNodeId`), since the static contract itself only copies properties it already declares.

**Zero seed data from CSV, live-write-only** — same precedent as `Contract`/`Signal`/`CutoverCriterion`: idempotency via `MERGE`-by-id, no `CREATE CONSTRAINT`. Direct CRUD via `api/modules/blueprint/` — no Decision gate (explicit greenfield call: this is editable config, not a ratified assertion about enterprise reality the way `Blueprint`, below, is).

---

## Onboarding Graph (transitional)

Not one of the five permanent domains — `foundation.md`'s "dashed fourth region," a phase rather than a subject-matter graph. `domain.md`'s Onboarding subdomain designs three aggregates (`Blueprint`, `CutoverCriterion`, `ContinuityBaseline`); `CutoverCriterion` (2026-09-25) and `Blueprint` (2026-09-26) are live so far, both first/second real slices of `track.md` Gap #8. `ContinuityBaseline` remains target — no graph footprint yet.

### `CutoverCriterion`
Per-workflow proof that a transition off legacy is measured, not asserted — `foundation.md` §0: *"Past that window it becomes a first-class, queryable `cutover-overdue` state."* Human-proposed only, via the same Decision-gate discipline as `Contract` (§ above): `POST /onboarding/cutover-criteria` (`api/modules/onboarding/repo.ts`'s `proposeCutoverCriterion`) writes only a `pending Decision {type: 'cutover-criterion-proposal'}` — the `CutoverCriterion` node itself is created only on approval, by `api/modules/intelligence/repo.ts`'s matching branch.

| Property | Type | Example |
|---|---|---|
| id | string | `CUT-{decisionId}` |
| workflowName | string | free text — no real `Workflow` node exists yet to reference (see below) |
| criterionDescription | string | `≥90% agreement with legacy tracker for 8 consecutive weeks` |
| systemOfRecord | string | `legacy` \| `vyra` — which system is authoritative right now (`foundation.md`: "exactly one system of record per workflow at any instant") |
| agreementRateTarget | float | `0.9` |
| dueBy | datetime | the proving-window deadline |
| status | string | `proving` \| `cutover-complete` — **`cutover-overdue` is never stored.** It's derived live at read time (`GET /onboarding/cutover-criteria`: `status = 'proving' AND dueBy < datetime()`), the same "coverage gap is a graph pattern, not a stamped flag" discipline Coverage Scoring already uses |
| enteredProvingAt | datetime | set on approval |
| createdAt | datetime | set on approval |

**No `ABOUT` edge on the proposing Decision — a deliberate, documented exception.** Every other Decision-write path in this codebase (`agents/tools/graph-write.ts`'s `writeDecision`, and every other `propose*` function in `api/modules/*/repo.ts`) merges `Decision -[:ABOUT]-> <real source node>`. `CutoverCriterion` has nothing real to point at: `Workflow`/`Program` are still "designed, not yet active" (Execution Graph, above) — `foundation.md` §0's cutover mechanism is defined per-workflow, but the graph has no `Workflow` entity yet for a criterion to reference by id. `workflowName` is a plain string until that changes.

**Zero seed data, live-write-only** — same as `Contract`'s `:HumanProposed` path and `Signal`. No CSV feed, no `CREATE CONSTRAINT` (matching `Contract`/`Signal`'s precedent — idempotency comes from `MERGE`-by-id on a caller/Decision-derived id, not a schema constraint).

### `Blueprint`
Per-facility proof that the enterprise's org/role/asset mapping is inferred and ratified, not self-asserted — `foundation.md` §2: *"The blueprint is inferred and proposed, never self-asserted... ratified through the same Decision gate as any other agent action."* Unlike `CutoverCriterion`, `Blueprint` references real, already-live nodes (`Facility`/`Role`/`Asset`), so — like `Contract` — it gets a real `ABOUT` edge and referential-integrity validation at proposal time (`api/modules/onboarding/spec.ts`'s `isValidBlueprintProposal`, mirroring `enterprise/spec.ts`'s `vendorExists`/`contractExists`). Human-proposed only, same discipline as `CutoverCriterion`: `POST /onboarding/blueprints` (`api/modules/onboarding/repo.ts`'s `proposeBlueprint`) writes only a `pending Decision {type: 'blueprint-proposal'}` — the `Blueprint` node itself is created only on approval, by `api/modules/intelligence/repo.ts`'s matching branch.

| Property | Type | Example |
|---|---|---|
| id | string | `BP-{decisionId}` |
| facilityId | string | the one `Facility` this blueprint is scoped to — the natural onboarding unit, same role `workflowName` plays for `CutoverCriterion` |
| scopeDescription | string | free text describing what this blueprint ratifies |
| status | string | always `'ratified'` — the node only exists once approved; no draft state (same discipline as `CutoverCriterion`) |
| ratifiedAt | datetime | set on approval |
| createdAt | datetime | set on approval |

Edges: `Blueprint -[:ABOUT]-> Facility` (the same node the proposing `Decision` is `ABOUT`, so the ratified node is traversable without going back through the `Decision`) and `Blueprint -[:COVERS]-> Role` / `Blueprint -[:COVERS]-> Asset`, one per id validated at proposal time — reuses the `COVERS` name already used for `Contract → Facility` and `AssuranceStatement → Regulation`, safe under the same `(relType, sourceLabel, targetLabel)` grouping.

**No agent-driven blueprint inference yet** — same deferral as `CutoverCriterion`: no onboarding agent family exists (Phase 11, unscoped), so this slice is human-proposed only. `BlueprintIsRatifiedSpecification` (`domain.md`) is trivially true by construction — there's no draft state on the node to check against.

**Zero seed data, live-write-only** — same as `CutoverCriterion`/`Contract`/`Signal`. No CSV feed, no `CREATE CONSTRAINT`.

**Explicitly not built in this slice**: `ContinuityBaseline` (pre-Vyra legacy-metrics snapshot captured as graph data), shadow-mode dual-write/parallel-run tracking, and decommissioning-as-a-Decision. See `track.md` Gap #8.

---

# Appendix B · Relationship Catalog

All relationships below are **live** and are the relationships the API actually queries. The first group is written by the batch ingest; the **Runtime & derived relationships** group at the end is authored at runtime or by a derived join (see §3.3 for who owns them).

### Knowledge Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `GOVERNED_BY` | Incident → Regulation | Incident is subject to this regulation |
| `IMPLEMENTS` | Control → Obligation | Control satisfies an obligation |
| `FAILED_AGAINST` | Incident → Control | Control failed during this incident |
| `IN_JURISDICTION` | Regulation → Jurisdiction | Regulation applies within this jurisdiction |
| `ISSUED_BY` | Regulation → Authority | Regulation is issued/enforced by this authority |
| `OPERATES_IN` | Authority → Jurisdiction | Authority's jurisdiction of operation |
| `BELONGS_TO` | Clause → Regulation **or** Clause → Standard | Clause's source document (polymorphic — a clause has exactly one parent, never both) |
| `DEFINED_BY` | Obligation → Clause | Obligation is defined by this clause |
| `BELONGS_TO` | Control → ComplianceArea | Control's compliance domain (`:Catalog` rows only — same name-reuse safety as Clause→Regulation/Standard above) |
| `BINDS_TO_TYPE` | Obligation → SubjectType | The entity type this obligation binds to, from the CPCB feed's `spo.subject` (`applicability.md` §3, step 1) |
| `GOVERNED_BY` | Regulation → ApplicabilityRule | The structured applicability trigger for this regulation (`applicability.md` §3, step 2) |
| `TESTS` | ApplicabilityRule → ApplicabilityAttribute | The fact(s) this rule's trigger reads — a bare edge for now, `op`/`value` await a real gazette number (`applicability.md` §3, step 2) |
| `REQUIRES_ACTIVITY` | Control → Activity | Many Controls (incl. cross-framework) may point at the same Activity — the reuse edge (`activity-model-plan.md`). Agent-written edges carry `origin`/`confidence`/`rationale`/`agentId`, same idiom as `correlation-intelligence`'s existing correlated `IMPLEMENTS` writes |

### Execution Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `HAS_TASK` | Incident → Task | Task assigned in response to incident |
| `REQUIRES_CAPA` | RCA → CAPA | Root cause analysis prescribes a corrective action |
| `ADDRESSES` | CAPA → Finding | Corrective action addresses the finding |
| `CLOSES` | Verification → CAPA | Verification closes the CAPA |
| `IMPLEMENTS` | Task → Control | Task is the recurring instance of what the Control requires (`:Catalog` rows only — reuses `IMPLEMENTS`, same as `Control -> Obligation`) |
| `APPLIES_TO` | Schedule → Task | Schedule's cadence applies to this Task (`:Catalog` rows only, 50 of 60 Tasks) |

### Operational Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `OCCURRED_AT` | Incident → Facility | Physical location of the incident |
| `INVOLVES` | Incident → Asset | Asset implicated in incident |
| `SUPPLIED_BY` | Asset → Vendor | Vendor responsible for asset |
| `MANAGED_BY` | Incident → Vendor | Vendor involved in incident |
| `LOCATED_AT` | Asset → Facility | Physical facility housing the asset |
| `BELONGS_TO` | Role → Organization | Role's org unit (reuses the `BELONGS_TO` name already used for Clause→Regulation/Standard; safe since `cli/projection/index.ts` groups edge batches by `(relType, sourceLabel, targetLabel)`, not `relType` alone) |
| `BELONGS_TO` | BusinessUnit → Organisation / Facility → BusinessUnit / Building → Facility / Floor → Building / Area → Floor / Asset → Area \| Floor \| Building | 2026-11-15 — the Tenant Blueprint instance tree (below): each node `BELONGS_TO` its nearest **present** ancestor per CSV row (a row may skip Building/Floor, in which case the edge jumps straight to the next populated level up). Reuses `BELONGS_TO` again, safe under the same `(relType, sourceLabel, targetLabel)` grouping — note `Organisation` (British spelling) is a distinct label from the existing `Organization` node above; they are unrelated concepts that happen to sound alike |
| `IN_COMPLIANCE_AREA` | Asset → ComplianceArea | Asset's compliance domain (mapped from `category`; `:Enterprise` rows only, 29 of 31 — `Security`-category assets have no mapping) |
| `WORKS_AT` | Person → Facility | Person has appeared at this facility (many-valued — every seeded Person WORKS_AT 2-4 facilities, no single "home" is supported by the data) |
| `HAS_ROLE` | Person → Role | Fires for 6 of 7 people via `cli/scripts/lib/title-role-map.ts`'s functional-domain title→role lookup (2026-09-22) — moved here from "Designed, not yet active" below; `QA Executive` has no defensible match and stays unmapped |
| `ESCALATES_TO` | Incident → Role | `{order}` — structured escalation chain alongside the free-text `escalationPath`, partial by design (2026-09-22); see `Incident` in Appendix A |
| `WITH_VENDOR` | Contract → Vendor | The vendor this service agreement is with |
| `COORDINATED_BY` | Contract → Role | Internal role coordinating this contract |
| `COVERS` | Contract → Facility | Facility(ies) this contract's site coverage applies to (many-valued — expanded from `Sites Covered`; reuses the `COVERS` name already used for `AssuranceStatement → Regulation`, safe under the same `(relType, sourceLabel, targetLabel)` grouping) |

### Tenant Blueprint Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `STARTS` | TenantBlueprint → Level | The first (shallowest) Level in the hierarchy chain |
| `NEXT` | Level → Level | Strict depth-ordered chain, one path, no branching — siblings/children appear in the *instance* tree (`BELONGS_TO`, above), not here |
| `HAS_PROPERTY` | Level → Property | One or more per Level — each Property's `ingestKey` is a CSV column name |

### Intelligence Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `HAS_FINDING` | Incident → Finding | Finding raised from this incident |
| `AGAINST` | Finding → Control | Finding raised against this control |
| `RAISED_BY` | Risk → Finding | Risk is scored from this finding |
| `ANALYSED_BY` | Finding → RCA | Finding's root cause is analysed by this RCA |

### Assurance Graph
| Relationship | From → To | Meaning |
|---|---|---|
| `PRODUCED_BY` | Evidence → Task | Evidence was generated by this task |
| `PART_OF` | Evidence → EvidencePackage | Evidence is bundled into this package (Phase 4b, synthetic) |
| `BACKED_BY` | Attestation → EvidencePackage | Attestation signs off on this evidence package (Phase 4b, synthetic) |
| `DERIVED_FROM` | AssuranceStatement → Attestation | Statement is derived from this attestation (Phase 4b, synthetic) |
| `COVERS` | AssuranceStatement → Regulation | Statement's posture claim covers this regulation (Phase 4b, synthetic — reuses `incident_regulation.csv`'s mapping) |
| `PREPARED_FOR` | AssuranceStatement → Audit | Statement was prepared as this audit's exportable proof (Phase 4b, synthetic) |

### Runtime & derived relationships
Authored at runtime (by the events sink or the agent runtime) or by a derived join, rather than by the batch ingest — see §3.3.

| Relationship | From → To | Meaning |
|---|---|---|
| `EMITTED_BY` | Signal → Asset | Links a live operational signal to the asset that raised it |
| `RAISED_BY` | Signal → Person | Who reported the signal — required at write time (2026-09-22), see `Signal` in Appendix A |
| `HAS_TASK` | Signal → Task | Follow-up work derived from a signal (reuses the `HAS_TASK` name used for `Incident → Task`) |
| `COVERED_BY` | Asset → Control | Asset falls under a control, derived through the shared `ComplianceArea`. Carries `origin: 'inferred'`, `confidence: 0.6`, `derivedAt` (2026-09-22, `cli/scripts/backfill-asset-control.ts`) — a taxonomy-only inference, not a validated per-asset review |
| `ABOUT` | Decision → * | An agent recommendation about some entity (polymorphic target — whatever the decision concerns); for `contract-proposal` this points at the `Vendor` (new contract) or prior `Contract` (amendment); for `warranty-proposal` (2026-10-04) this points at the `Asset` (new warranty) or prior `Warranty` (renewal); for `permit-proposal` (2026-10-04) this points at the `Facility` (new permit) or prior `Permit` (renewal); for `blueprint-proposal` (2026-09-26) this points at the `Facility` the blueprint is scoped to; for `hazard-proposal`/`emergency-plan-proposal` (2026-10-04) this points at the `Facility`; for `hazard-assessment-proposal` (2026-10-04) this points at the `Hazard`; for `report-submission-proposal` (2026-10-04) this points at the `Report`; for `subject-type-proposal` (2026-11-18) this points at the `Asset` being classified |
| `RESULTED_IN` | Decision → Control/Finding/Risk/Audit/Contract/Warranty/Permit/CutoverCriterion/Blueprint/Hazard/HazardAssessment/EmergencyPlan/ReportSubmission/SubjectType/Asset | The reverse of `ABOUT` — points from an *approved* Decision to the real node its approval created. Written only on approval (never reject, since nothing is created); `assurance-package-proposal` links to `Audit` only, not the full chain, since the rest is already reachable from it via `PREPARED_FOR`/`DERIVED_FROM`/`BACKED_BY`/`PART_OF`. Added 2026-08-23 to back a per-Decision origin→result timeline in the Intelligence UI — `GET /intelligence/decisions` now also resolves `ABOUT`/`RESULTED_IN` server-side rather than the UI inferring either from `Decision.id`/result-id string conventions. `contract-proposal` (2026-09-22) links to the new `Contract:HumanProposed` node. `cutover-criterion-proposal` (2026-09-25) links to the new `CutoverCriterion` node — the one `RESULTED_IN` target whose proposing Decision carries **no** `ABOUT` edge, since no real `Workflow` node exists yet to point at (see Appendix A's `CutoverCriterion` entry). `blueprint-proposal` (2026-09-26) links to the new `Blueprint` node. `hazard-proposal`/`hazard-assessment-proposal`/`emergency-plan-proposal` (2026-10-04) link to the new `Hazard`/`HazardAssessment`/`EmergencyPlan` nodes respectively. `report-submission-proposal` (2026-10-04) links to the new `ReportSubmission` node. `warranty-proposal` (2026-10-04) links to the new `Warranty:HumanProposed` node. `permit-proposal` (2026-10-04) links to the new `Permit:HumanProposed` node. `subject-type-proposal` (2026-11-18) links to the matched `SubjectType` on a real classification, or to the `Asset` itself when the agent proposed `"none"` — the documented-absence path, same idiom `deviation-assessment`'s uncovered-`Signal` branch already uses |
| `REVIEWED_BY` | Decision → Person | Phase 7 — human reviewer attribution on approve/reject, written only when `reviewedBy` resolves to a real seeded `Person.id` |
| `IMPLEMENTS` | Control:AgentProposed → Obligation | Phase 7 — approved `control-recommendation`; same relationship the catalog pipeline already uses, on a `:AgentProposed`-labeled `Control` |
| `AGAINST` / `ABOUT` | Finding:AgentProposed → Control / Signal | Phase 7 — approved `deviation-assessment`; `AGAINST` per covered `Control`, or `ABOUT` the `Signal` directly if the asset had no coverage |
| `RAISED_BY` | Risk:AgentProposed → Finding | Phase 8 — approved `risk-assessment`; same relationship the legacy pipeline already uses, on a `:AgentProposed`-labeled `Risk` |
| `PART_OF` / `BACKED_BY` / `DERIVED_FROM` / `COVERS` / `PREPARED_FOR` | EvidencePackage:AgentProposed / Attestation:AgentProposed / AssuranceStatement:AgentProposed chain | Phase 8 — approved `assurance-package-proposal`; the same five Assurance-graph relationships above, now also writable live (not only by Phase 4b's batch script) on `:AgentProposed`-labeled nodes |
| `WITH_VENDOR` / `COORDINATED_BY` | Contract:HumanProposed → Vendor / Role | 2026-09-22 — approved `contract-proposal`; same relationships the enterprise pipeline already uses, on a `:HumanProposed`-labeled `Contract`. An amendment additionally `SET`s `supersededBy` on the prior `Contract` — the only write ever made to that node |
| `ABOUT` / `COVERS` | Blueprint → Facility / Blueprint → Role / Blueprint → Asset | 2026-09-26 — approved `blueprint-proposal`; `ABOUT` links the ratified `Blueprint` to the same `Facility` its proposing Decision is `ABOUT`, `COVERS` links it to each validated `Role`/`Asset` id — reuses `COVERS`, already used for `Contract → Facility` and `AssuranceStatement → Regulation`, safe under the same `(relType, sourceLabel, targetLabel)` grouping |
| `LOCATED_AT` | Hazard → Facility / Asset | 2026-10-04 — approved `hazard-proposal`; reuses `LOCATED_AT`, already `Asset → Facility`. The `Asset` edge is only written when the proposal named one and it resolves. `domain-extension.md` §8.4(a) |
| `ASSESSED_BY` | Hazard → HazardAssessment | 2026-10-04 — approved `hazard-assessment-proposal`; new relationship, mirrors `Finding -[:ANALYSED_BY]-> RCA`'s exact direction/naming convention. `domain-extension.md` §8.4(b) |
| `COVERS` | EmergencyPlan → Facility | 2026-10-04 — approved `emergency-plan-proposal`; reuses `COVERS`, already used for `Contract`/`Permit` → `Facility` and `AssuranceStatement → Regulation`/`Blueprint → Role,Asset`. `domain-extension.md` §8.4(c) |
| `FILED_AGAINST` | ReportSubmission → Report | 2026-10-04 — approved `report-submission-proposal`; the tenant's actual filing event, against the `Report` requirement it satisfies. Moved here from "Designed, not yet active" — `track.md` Gap #20 |
| `SUBMITTED_TO` | ReportSubmission → Authority | 2026-10-04 — approved `report-submission-proposal`; the filing recipient, which can differ from the regulation's own `ISSUED_BY` authority (e.g. CGWA vs SPCB). Moved here from "Designed, not yet active" |
| `COVERS` / `WITH_VENDOR` | Warranty:HumanProposed → Asset / Vendor | 2026-10-04 — approved `warranty-proposal`; `COVERS` reuses the name already used for `Contract`/`Permit → Facility` and `AssuranceStatement → Regulation`/`Blueprint → Role,Asset` (here, `-> Asset` instead); `WITH_VENDOR` reuses `Contract`'s exact edge for the same real-world relationship. A renewal additionally `SET`s `supersededBy` on the prior `Warranty` — the only write ever made to that node. `domain-extension.md` §7.4(d) |
| `ISSUED_BY` / `COVERS` | Permit:HumanProposed → Authority / Facility | 2026-10-04 — approved `permit-proposal`; `ISSUED_BY` reuses `Regulation → Authority`'s name (first reuse of `Authority` outside Knowledge); `COVERS` reuses `Contract`/`Warranty`'s site-scope idiom. Moved here from "Designed, not yet active" |
| `COVERED_BY_CONSENT` | Asset → Permit:HumanProposed | 2026-10-04 — approved `permit-proposal`; asset-level instrument scope, **required** per `grc_registry_model_explorer.html`'s explicit justification: without it, a Permit renewal/amendment can't identify which Assets it covers. Many-valued (an Asset may be covered by more than one Permit, e.g. a DG Set under both an Air-Act consent and an HWM authorization). Deliberately reversed direction (Asset → Permit, not Permit → Asset) — validated non-empty at proposal time. A renewal additionally `SET`s `supersededBy` on the prior `Permit` — the only write ever made to that node. Moved here from "Designed, not yet active" — `domain-extension.md` §7.4(c) |
| `OF_TYPE` | Asset → SubjectType | 2026-11-18 — approved `subject-type-proposal`; the tenant-side half of `applicability.md` §3/§7 step 3 — classifies a real `Asset` against the seeded `SubjectType` vocabulary (bridge between a catalog `Obligation`'s `spo.subject` and a tenant's own entities). Written by the new `applicability-intelligence` agent family (`agents/agents/applicability-intelligence/index.ts`) proposing, one `Decision` per unclassified `Asset`, either a `SubjectType.id` or the literal `"none"`; the API's `APPROVE_SUBJECT_TYPE_PROPOSAL` only writes the edge when a real `SubjectType` was matched — a `"none"` proposal approves to no edge at all (`RESULTED_IN` the `Asset` itself instead), the documented-absence outcome `applicability.md` §6's own worked example expects for assets like `Fire System`/`Borewell` that no seeded `SubjectType` covers yet. Moved here from "not yet built" (see this doc's `SubjectType` entry in Appendix A) |
| `INSTANCE_OF` | Task → Activity | 2026-12-19 — `activity-model-plan.md`'s D7/D8 addendum: `cli/scripts/generate-matrix-activities-and-tasks.ts` backfills a 1:1 `Activity` for every `Control` feeding the obligation-control-matrix boards (`cpcb`/`iso`/`esg`/`amc-insurance`/`fire`), plus a `Task` (+ `Schedule` where the Obligation's cadence is Fixed) for every such Control that didn't already have one from the original `09_Task_Master` board. Moved here from "Designed, not yet active" (D4) now that it has something to attach to |

### Designed, not yet active
Part of the designed model, awaiting the entities they connect — they carry no data today.

| Relationship | From → To | Meaning |
|---|---|---|
| `PART_OF` | Task → Workflow, Workflow → Program | Places a task within its workflow, and a workflow within its program |
| `WAIVES` | Exception → Obligation | Records a formal exception that waives an obligation |
| `HAS_ASSIGNMENT` | Task → Assignment | Points a Task at the Assignment governing who executes it and at what autonomy level |
| `ASSIGNED_TO` | Assignment → Actor | Resolves to whichever actor — human or agent — the assignment names |
| `ASSIGNED_TO` | Task → Vendor | 2026-10-03 — vendor-executed compliance work (e.g. AMC-performed stack monitoring); reuses `ASSIGNED_TO`, safe under the same `(relType, sourceLabel, targetLabel)` grouping as `Assignment → Actor` above. Journey v1-plan.md Phase J0 Sub-phase 2 |
| `REQUIRES_FILING` | Obligation → Report | 2026-10-03 — an obligation names the recurring statutory report it must file (e.g. Form V). Seeded by Phase J0 Sub-phase 1 Step 2's CPCB catalog ingest |
| `VERIFIES` | Task → EmergencyPlan | 2026-10-04 — the registry's `Drill` concept, resolved onto a recurring `Task` rather than a new node (`domain-extension.md` §8.3/§8.4(c)). Awaiting a live Drill-task generator keyed off `EmergencyPlan.drillFrequency` — `EmergencyPlan` has no CSV feed to hook a batch generator into, and no agent family targets it yet |

---

# Appendix C · CSV Feed Files

All feeds live under `cli/feeds/csv/<domain>/`.

| Domain | File | Rows | Description |
|---|---|---|---|
| operational | incidents.csv | 7 | Central incident nodes |
| operational | facilities.csv | 7 | FAC-1002 to FAC-1008 |
| operational | assets.csv | 7 | Equipment involved in incidents |
| operational | vendors.csv | 7 | VND-2002 to VND-2008 |
| operational | people.csv | 7 | Extracted from free-text name fields across the legacy dataset (Phase 6) |
| knowledge | regulations.csv | 16 | All regulatory frameworks |
| knowledge | controls.csv | 15 | Policies & SOPs per incident; carries a `docType` (`policy`/`sop`) column since 2026-09-22 |
| execution | tasks.csv | 24 | Compliance tasks per incident |
| execution | capas.csv | 20 | Corrective actions |
| execution | verifications.csv | 13 | CAPA closure verification |
| intelligence | findings.csv | 15 | Audit findings |
| intelligence | risks.csv | 7 | Risk assessments |
| intelligence | rcas.csv | 15 | Root cause analyses |
| assurance | evidence.csv | 30 | Evidence artifacts (gained `packageId` FK, Phase 4b) |
| assurance | evidence-packages.csv | 7 | **Synthetic (Phase 4b)** — one bundle per Incident |
| assurance | attestations.csv | 7 | **Synthetic (Phase 4b)** — one sign-off per package |
| assurance | assurance-statements.csv | 7 | **Synthetic (Phase 4b)** — one posture statement per attestation |
| assurance | audits.csv | 7 | **Synthetic (Phase 4b)** — one engagement per Incident |

**Catalog feeds** (`cli/feeds/csv/catalog/`, loaded by `cli/orchestration/catalog-sync.ts` via `cli/domains/catalog/ingest-hints.json`, generated by `cli/scripts/convert-catalog-seed.ts` from `.design/.docs/data.csv`):

| Domain | File | Rows | Description |
|---|---|---|---|
| catalog | jurisdictions.csv | 2 | Derived distinct values (India, UK) |
| catalog | authorities.csv | 8 | Regulatory authorities |
| catalog | regulations.csv | 12 | `:Catalog`-labeled, distinct from the 16 above; includes a real second version (`REG-001-V2`, `catalogVersion: '2.0'`) exercising `supersededBy`, since 2026-09-22 |
| catalog | standards.csv | 10 | Industry/ISO standards |
| catalog | clauses.csv | 34 | Polymorphic parent: `regulationId` XOR `standardId`; carries `sourceDocumentId`/`sourceAnchor` since 2026-09-22 |
| catalog | obligations.csv | 34 | `06_Obligations`, mapped 1:1; inherits its parent Clause's `sourceDocumentId`/`sourceAnchor` since 2026-09-22 |
| catalog | complianceAreas.csv | 10 | `07_Compliance_Areas`, 1:1 |
| catalog | controls.csv | 30 | `08_Operational_Controls`, `:Catalog`-labeled, distinct from the 15 legacy `controls.csv` above |
| catalog | tasks.csv | 60 | `09_Task_Master`, kept thin (id/name/controlId/frequency/priority/status), `:Catalog`-labeled, distinct from the 24 legacy `tasks.csv` above. `status` (since 2026-09-22): `open` for the 50 Fixed-schedule rows, `closed` for the 10 event/risk/AI-triggered rows with no `Schedule` |
| catalog | schedules.csv | 50 | `13_Schedule_Rules` filtered to `Schedule Type = Fixed` rows, `:Catalog`-labeled |

No `edgeMap` for catalog feeds — every catalog relationship is an embedded FK (`v2.ts` `rels`), same mechanism `Regulation`/`Clause`/`Obligation`/`Control` already use.

**Enterprise feeds** (`cli/feeds/csv/enterprise/`, loaded by `cli/orchestration/enterprise-sync.ts` via `cli/domains/enterprise/ingest-hints.json`, generated by `cli/scripts/convert-enterprise-seed.ts` from the same `.design/.docs/data.csv`):

| Domain | File | Rows | Description |
|---|---|---|---|
| enterprise | organizations.csv | 12 | Deduped Company/BusinessUnit/Department combos |
| enterprise | roles.csv | 16 | `18_Roles_Master`, 1:1 |
| enterprise | facilities.csv | 20 | Deduped to Site granularity from `11_Spatial_Mapping` |
| enterprise | assets.csv | 31 | `19_Asset_Equipment_Master`, carries `LOCATED_AT` FK to Facility + `complianceAreaId` (29 of 31 rows — `Security` category unmapped) |
| enterprise | vendors.csv | 12 | `20_Vendor_Master`, second `Vendor` batch (`VEN-001`–`VEN-012`), id/name only |
| enterprise | contracts.csv | 12 | `20_Vendor_Master`, 1:1, id reuses the real `Contract Reference` value, embedded FKs `WITH_VENDOR`/`COORDINATED_BY` |

**Two `edgeMap` entries for enterprise feeds:** `cli/feeds/csv/enterprise/edges/contract_facility.csv` (180 rows) — `Contract → COVERS → Facility`, many-valued, expanded from `Sites Covered` via a regex range parse (same edges-CSV mechanism the `grc` domain already uses for `person_facility.csv`); and, since 2026-09-22, `cli/feeds/csv/edges/incident_escalation.csv` — `Incident → ESCALATES_TO {order} → Role`, generated by `cli/scripts/generate-escalation-seed.ts`. It's registered here (not in the `grc` domain, where `Incident` is actually seeded) because `Role` — the edge's target — only exists once enterprise-sync's own node batch has run; referencing it from `domains/enterprise/ingest-hints.json` is what makes the load order work, per `cli/runtime/index.ts`'s nodes-before-edges rule within a single pipeline run. Every other enterprise relationship is an embedded FK.

**Edge files** (`cli/feeds/csv/edges/`):
| File | Rows | Relationship |
|---|---|---|
| incident_regulation.csv | 18 | Incident → GOVERNED_BY → Regulation |
| incident_control.csv | 15 | Incident → FAILED_AGAINST → Control |
| incident_asset.csv | 7 | Incident → INVOLVES → Asset |
| incident_vendor.csv | 7 | Incident → MANAGED_BY → Vendor |
| incident_finding.csv | 15 | Incident → HAS_FINDING → Finding |
| finding_rca.csv | 15 | Finding → ANALYSED_BY → RCA |
| rca_capa.csv | 20 | RCA → REQUIRES_CAPA → CAPA |
| capa_verification.csv | 13 | Verification → CLOSES → CAPA |
| incident_task.csv | 24 | Incident → HAS_TASK → Task |
| assurance_statement_regulation.csv | 18 | **Synthetic (Phase 4b)** — AssuranceStatement → COVERS → Regulation |
| assurance_statement_audit.csv | 7 | **Synthetic (Phase 4b)** — AssuranceStatement → PREPARED_FOR → Audit |
| person_facility.csv | 14 | Phase 6 — Person → WORKS_AT → Facility (many-valued, see `Person` in Appendix A) |

**Enterprise pipeline total: 214 nodes, 224 edges** (179 nodes + 141 edges through Phase 2, plus Phase 4b's 28 synthetic Assurance nodes (7 each of `EvidencePackage`/`Attestation`/`AssuranceStatement`/`Audit`) + 69 synthetic edges (30 `PART_OF` + 7 `BACKED_BY` + 7 `DERIVED_FROM` + 18 `COVERS` + 7 `PREPARED_FOR`), plus Phase 6's 7 `Person` nodes + 14 `WORKS_AT` edges). **Catalog pipeline total: 249 nodes, 268 edges** (`:Catalog`-labeled, separate `catalog-sync.ts` run — 99 original + 10 `ComplianceArea` + 30 `Control` + 60 `Task` + 50 `Schedule`; 98 original edges + 30 `IMPLEMENTS` (Control→Obligation) + 30 `BELONGS_TO` + 60 `IMPLEMENTS` (Task→Control) + 50 `APPLIES_TO` (Schedule→Task)). **Enterprise Context pipeline total: 103 nodes, 280 edges** (`:Enterprise`-labeled, separate `enterprise-sync.ts` run — 12 Organization, 16 Role, 20 Facility, 31 Asset, 12 Vendor, 12 Contract; 16 `BELONGS_TO` + 31 `LOCATED_AT` + 29 `IN_COMPLIANCE_AREA` + 12 `WITH_VENDOR` + 12 `COORDINATED_BY` + 180 `COVERS`). **Derived/live-write total: 101 `COVERED_BY` edges** (`backfill-asset-control.ts`, one-time) **+ Signal/Task/Decision created ad hoc via the API and agent runtime** (no fixed count — driven by live events, not seed data).

---

# Appendix D · Neo4j Constraints & Indexes

### Constraints
```cypher
CREATE CONSTRAINT inc_id FOR (n:Incident)   REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT reg_id FOR (n:Regulation)  REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ctl_id FOR (n:Control)     REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ast_id FOR (n:Asset)       REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT fac_id FOR (n:Facility)    REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT vnd_id FOR (n:Vendor)      REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT tsk_id FOR (n:Task)        REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT fnd_id FOR (n:Finding)     REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT rsk_id FOR (n:Risk)        REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT rca_id FOR (n:RCA)         REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT capa_id FOR (n:CAPA)       REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT ver_id FOR (n:Verification) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT evd_id FOR (n:Evidence)    REQUIRE n.id IS UNIQUE;
```

### Indexes
```cypher
CREATE INDEX inc_risk    FOR (n:Incident)  ON (n.riskRating);
CREATE INDEX inc_status  FOR (n:Incident)  ON (n.status);
CREATE INDEX fnd_sev     FOR (n:Finding)   ON (n.severity);
CREATE INDEX fnd_status  FOR (n:Finding)   ON (n.status);
CREATE INDEX rsk_score   FOR (n:Risk)      ON (n.residualScore);
CREATE INDEX capa_status FOR (n:CAPA)      ON (n.status);
CREATE INDEX ast_fac     FOR (n:Asset)     ON (n.facilityId);
```

---

# Appendix E · Data Lineage

```
Enterprise_GRC_Incident_Graph_With_NodeIDs.xlsx
    1 sheet, 7 rows, 31 columns (denormalized)
    └─ convert_excel.py
        ├─ 13 node CSV files (179 nodes)
        └─ 9 edge CSV files (134 edges)

.design/.docs/data.csv
    22-worksheet dump, Industrial Parks/Warehouse/3PL vertical
    ├─ cli/scripts/convert-catalog-seed.ts
    │   ├─ 6 catalog node CSV files (99 nodes)
    │   └─ 0 edge CSV files (all catalog rels are embedded FKs)
    └─ cli/scripts/convert-enterprise-seed.ts
        ├─ 4 enterprise node CSV files (79 nodes)
        └─ 0 edge CSV files (all enterprise rels are embedded FKs)
```

**Source column → Graph mapping (enterprise seed):**

| Excel Column | Interpretation | Graph Node |
|---|---|---|
| Audit | Incident name | Incident.name |
| Audit Schedule Type | Planned/Adhoc | Incident.scheduleType |
| Incident ID | Planning timestamp | Incident.planningTime |
| Planned Audit Time | Audit execution time | Incident.auditTime |
| Incident | Incident occurred time | Incident.incidentTime |
| Applicability & Scope | Incident scope | Incident.scope |
| Regulations | Pipe-separated regulations | → Regulation nodes |
| Facility | Facility code (FAC-*) | Facility.id |
| Business Unit | Org unit | Incident.businessUnit |
| Asset ID | Asset identifier | Asset.id |
| Asset | Asset name | Asset.name |
| Facility ID (mislabeled) | Vendor code (VND-*) | Vendor.id |
| Vendor (mislabeled) | Vendor contact person | Vendor.contactName |
| Failed Controls (mislabeled) | Reviewer name | Incident.reviewedBy |
| Policies & SOPs | Pipe-separated controls | → Control nodes |
| Compliance Tasks | Pipe-separated tasks | → Task nodes |
| Vendor ID | Empty in source | — |
| Evidence | Pipe-separated artifacts | → Evidence nodes |
| Captured By | Empty in source | — |
| Workflow Escalation Path | Arrow-separated chain | Incident.escalationPath |
| Reviewed By | Empty in source | — |
| Risk Scoring | Likelihood=N\|Severity=N\|... | Risk node |
| Audit Findings | Pipe-separated findings | → Finding nodes |
| RCA | Pipe-separated root causes | → RCA nodes |
| CAPA | Pipe-separated actions | → CAPA nodes |
| Verification | Pipe-separated results | → Verification nodes |
| Closure | Closure statement | Incident.closure |
| Dashboard Metrics Impacted | KPI names | Incident.dashboardMetrics |
| Continuous Monitoring | AI monitoring description | Incident.continuousMonitoring |

---

# Appendix F · Document History

**Version 1.18** — Canonical. Reconciled against the running pipeline (`v2.ts` + `ingest-hints.json`) and API queries (`api/modules/*/repo.ts`).

| Date | Change |
|---|---|
| 2026-07-21 | Reconciled relationship-vocabulary drift against the live write path; established this doc as schema ground truth. |
| 2026-07-22 | Extended with the Global Compliance Catalog (`Authority`/`Jurisdiction`/`Standard`/`Clause`/`Requirement` + `:Catalog` convention). |
| 2026-07-23 | Relocated from `.design/graph.md`, renamed in the 3-doc consolidation (`vyra-landscape.md` / `graph.md` / `plan.md`) — no content changed in the move. |
| 2026-07-25 | Extended with Enterprise Context (`Organization`/`Role`/`Facility`/`Asset` + `:Enterprise` convention, `LOCATED_AT`). |
| 2026-07-26 | Extended with Live Operational Context + the first real agent (`Signal`, `Decision`, `COVERED_BY`, live write paths), and the 52-Week Compliance Calendar (`Task`/`Schedule` catalog batch, `APPLIES_TO`, `IMPLEMENTS`). |
| 2026-08-08 | Restructured into narrative Parts (Orientation → Conceptual Model → Data Flow & Ownership → Working with the Graph) + reference Appendices A–F, for standalone stakeholder reading. Added the Layered Graph Model, 7-Layer mapping, and traceability-flow diagrams. Raised Part III to a conceptual data-flow/ownership view (implementation and build-status detail moved to the plan/appendices). **No schema facts changed.** |
| 2026-08-16 | Phase 4b — documented and fed the previously-dormant Assurance chain (`EvidencePackage`, `Attestation`, `AssuranceStatement`, `Audit`), all four **synthetic, script-generated 1:1 off the 7-incident dataset** (`cli/scripts/generate-assurance-seed.ts`) rather than a real audit-trail source — flagged explicitly as a placeholder in Appendix A. Added `PART_OF` (Evidence→EvidencePackage), `COVERS` (AssuranceStatement→Regulation), `PREPARED_FOR` (AssuranceStatement→Audit); `BACKED_BY`/`DERIVED_FROM` went live for the first time. |
| 2026-08-16 | Agent runtime swapped from the Anthropic API to a local Ollama LLM (`llama3.1:8b`, no API key) — no schema change, but `Decision.rationale`/`Decision.confidence` descriptions reworded provider-neutral. See `plan.md`'s Phase 3 follow-up. |
| 2026-08-16 | Phase 5 — new `signal-intelligence` agent (no schema change, reuses `Signal`/`Decision`). Phase 6 — `Person` fed for the first time (7 rows, extracted from free-text name fields already in the legacy dataset), added `roleTitle` prop, `WORKS_AT` went live as a many-valued relationship, `HAS_ROLE` remains declared-but-unfired (documented gap). |
| 2026-08-16 | Phase 7 — Human-in-the-Loop Decision Gate. `Decision` gained `recommendedControlType`/`reviewedBy`/`reviewedAt`/`reviewNote` and a real `status` state machine (`pending → approved/rejected`) via new `POST /intelligence/decisions/:id/{approve,reject}`. New `REVIEWED_BY` (Decision→Person) went live. Approval now writes the thing the agent recommended: a `Control:AgentProposed` (`-[:IMPLEMENTS]-> Requirement`, excluded from `getCoverageScore()`) for `control-recommendation`, or a `Finding:AgentProposed` (`-[:AGAINST]-> Control` per id if covered, else `-[:ABOUT]-> Signal`) for `deviation-assessment`. `:AgentProposed` is a fourth Control/Finding origin label alongside `:Catalog`/`:Enterprise`/unlabeled-legacy. |
| 2026-08-16 | Phase 8 — Complete the Agent Roster. `Decision` gained two more types: `risk-assessment` (`proposedLikelihood`/`proposedConsequence`/`proposedRating`) and `assurance-package-proposal` (`proposedPosture`, computed not LLM-decided). `:AgentProposed` now extends to `Risk` (`-[:RAISED_BY]-> Finding`, inherentScore/residualScore computed as likelihood×consequence, deliberately *not* excluded from `getRiskRollup()` unlike Control's Coverage Score exclusion) and to the full Assurance chain — `EvidencePackage`/`Attestation`/`AssuranceStatement`/`Audit` — which `assurance-intelligence` now proposes live for any Incident with unbundled Evidence, going through the same `PART_OF`/`BACKED_BY`/`DERIVED_FROM`/`COVERS`/`PREPARED_FOR` relationships Phase 4b's synthetic batch used, now also writable live. Phase 4b's `generate-assurance-seed.ts` is unchanged and still owns the original 7-incident historical batch. All four Assurance list endpoints now return an `origin: 'agent-proposed' \| 'synthetic'` field (from `labels(n)`) so callers can tell the two apart. |
| 2026-08-22 | L1 Knowledge — Contracts. New `Contract` node (Operational graph, 12 rows from `20_Vendor_Master`, id reuses the real `Contract Reference` value) plus a second `Vendor` batch (`:Enterprise`, `VEN-001`–`VEN-012`). New relationships `WITH_VENDOR` (Contract→Vendor), `COORDINATED_BY` (Contract→Role), and `COVERS` (Contract→Facility, many-valued, 180 edges, expanded from `Sites Covered` via a mechanical range parse against the 20 `:Enterprise` Facility rows already seeded in Phase 2). `enterprise-sync.ts` gained its first-ever `edgeMap` processing step (previously only `catalog-sync.ts`/the base `grc` pipeline processed `edgeMap`; enterprise's was declared but unused). `InsuranceClause` (`21_Insurance_Risk_Clauses`) surfaced during scoping but stays explicitly out — it belongs in the Assurance graph, a separate future decision. |
| 2026-08-23 | New `RESULTED_IN` (Decision → Control/Finding/Risk/Audit), the reverse of `ABOUT`, written only on approval. Backs a horizontal origin→reasoned→reviewed→result timeline on the Intelligence UI's Decision cards — `GET /intelligence/decisions` now resolves both `ABOUT` and `RESULTED_IN` server-side (`api/modules/intelligence/repo.ts`'s `listDecisions`) instead of the UI guessing either end from `Decision.id`/result-id naming conventions. No new node types; purely a traceability relationship on top of the existing Phase 7/8 approval writes. |
| 2026-09-06 | Added a third traversal pattern to Part IV, **Execution Traceability — Task to Regulation** (`Task -[:IMPLEMENTS]-> Control -[:IMPLEMENTS]-> Requirement -[:DEFINED_BY]-> Clause -[:BELONGS_TO]-> Regulation\|Standard`), closing the `artifacts/TODO.md` item tracked since the 2026-08-23 architecture diagrams. No schema change — purely documenting an existing chain. Also: `.design/` doc set consolidated — new `.design/README.md` front door, `foundation.md` cross-linked everywhere (previously orphaned), `plan.md` trimmed to sequencing/open-decisions only, `track.md` row prose condensed, full historical build narrative (Phases 0–9) relocated verbatim to new `.design/__ref/implementation-history.md`. |
| 2026-09-06 | Repositioned as a **technical reference** following the `.design` consolidation: `vyra-landscape.md` was retired into `foundation.md`, which is now the capability specification (what Vyra is, the 7-layer operating model, the value case, the guarantees). This doc's header, audience list and Part I were retuned accordingly — the "compliance experts can stop after Part II" reading path was removed, and Part I now points at the foundation doc for the *why* rather than restating it. All four `vyra-landscape.md` citations repointed to `foundation.md`. **No schema change.** |
| 2026-09-07 | Added `Assignment` and `Actor` as designed-not-active node types (Execution Graph), plus `HAS_ASSIGNMENT` (Task→Assignment) and `ASSIGNED_TO` (Assignment→Actor) relationships — closing the gap flagged in `.design/domain.md`'s Cross-cutting subdomain: `foundation.md` §2's "the autonomy level is a property of the assignment, not of the platform" had zero graph footprint until now. **No live schema change** — no seed data, no write path. `Decision.autonomyLevel` remains the only live autonomy-level property, and records one proposal's level, not a standing Task/workflow assignment. |
| 2026-09-09 | Renamed `Requirement` → `Obligation` (node label + `requirementId`/`requirementIds` FK properties → `obligationId`/`obligationIds`), across the ingestion contract, API, agents, and UI. Ubiquitous Language correction, not a modeling change: the source data's own worksheet is `06_Obligations` with an `ObligationID` key, and ISO 37301 calls this concept "compliance obligation" — the graph's node name had simply never caught up to the term the data, the domain, and `domain.md`'s own prose already used. `mandatory`/`obligationType` properties, and the `DEFINED_BY`/`IMPLEMENTS` relationship names, are unchanged. Earlier entries in this table that say "Requirement" describe what was built at the time and are left as written, per this doc's own append-and-supersede convention — see the row above for the same treatment of the `vyra-landscape.md` rename. |
| 2026-09-22 | Closed 12 of `track.md`'s 17 onboarding-readiness gaps in one batch (excluding #2/#6, already correct-by-design, and #7/#8/#9, scoped for their own dedicated design pass). Schema/relationship changes: `Control.docType` (policy/sop, legacy feed only); `Clause`/`Obligation.sourceDocumentId`/`sourceAnchor`; `Regulation.catalogVersion`/`supersededBy` now exercised (`REG-001`/`REG-001-V2`); new `ESCALATES_TO {order}` (Incident→Role, partial); `HAS_ROLE` now fires for 6 of 7 people (moved out of "designed, not yet active"); `Signal.raisedBy` + new `RAISED_BY` (Signal→Person), required at write time; `COVERED_BY` gained `origin`/`confidence`/`derivedAt`; `Task.status` constrained to a 4-value vocabulary + `statusUpdatedAt`/`lastTriggeredAt`, with the 10 non-Fixed-schedule `:Catalog` Tasks now starting `closed` and reactivating on their real trigger; `Contract.effectiveFrom`/`supersededBy` + new `:HumanProposed` origin label, always created via a `contract-proposal` Decision, never an in-place edit (Contracts, like Regulations, are append-and-supersede); `Decision.origin`/`proposedBy` + `contract-proposal` type. Also: universal `syncedAt`/`sourceRevision` stamping on every batch-synced node/edge; a generic edge-property mechanism in the compiler/projection/runtime pipeline (`GraphEdge.props`/`EdgeDef.propCols`); `control-intelligence` gained bounded multi-turn tool-calling (`reasonWithTools`, one family only) and agreement-rate-aware prompting. New `ui/src/features/knowledge/knowledge.tsx` (previously a TODO stub). No breaking changes to any existing live query. |
| 2026-09-25 | Gap #8, first real slice — new `## Onboarding Graph (transitional)` section, new `CutoverCriterion` node (live, `:HumanProposed`-style: `POST /onboarding/cutover-criteria` creates only a `pending Decision {type: 'cutover-criterion-proposal'}`; the node itself is created on approval, `api/modules/intelligence/repo.ts`'s matching `resolveDecision` branch). `RESULTED_IN` extended to include `CutoverCriterion` as a target. This is the one Decision-write path in the codebase with **no `ABOUT` edge** — no real `Workflow` node exists yet to reference, so `workflowName` is a plain string, not a relationship; flagged explicitly rather than fabricated. `status` is only ever written as `proving`/`cutover-complete` — `cutover-overdue` is derived live at read time (`dueBy < datetime()`), never stamped, matching Coverage Scoring's existing live-query discipline. `Blueprint`/`ContinuityBaseline` (`domain.md`'s other two Onboarding aggregates) remain target — not built in this slice. New `ui/src/features/onboarding/onboarding.tsx` (previously nonexistent). |
| 2026-09-26 | Gap #8, second slice — new `Blueprint` node (live, same `:HumanProposed`-style discipline as `CutoverCriterion`/`Contract`: `POST /onboarding/blueprints` creates only a `pending Decision {type: 'blueprint-proposal'}`; the node itself is created on approval, `api/modules/intelligence/repo.ts`'s matching `resolveDecision` branch). Unlike `CutoverCriterion`, `Blueprint` references real live nodes (`Facility`/`Role`/`Asset`), so it gets a real `ABOUT` edge (Decision and Blueprint both point at the scoped `Facility`) plus new `COVERS` edges (Blueprint→Role, Blueprint→Asset, reusing the existing `COVERS` name) — validated referentially at proposal time (`api/modules/onboarding/spec.ts`'s `isValidBlueprintProposal`, same discipline as `enterprise/spec.ts`'s `vendorExists`/`contractExists`). `RESULTED_IN` and `ABOUT`'s polymorphic-target note both extended to include `Blueprint`/`blueprint-proposal`. No agent-driven blueprint inference yet — human-proposed only, same Phase-11 deferral as `CutoverCriterion`. `ContinuityBaseline`, shadow-mode dual-write tracking, and decommissioning-as-a-Decision remain target. `ui/src/features/onboarding/onboarding.tsx` gained a blueprint proposal form and ratified-blueprints list. |
| 2026-10-04 | Gap #21 (`track.md`) decision pass + first slice, from the Fire/Hazard cluster in `grc_registry_model_explorer.html` (see `domain-extension.md` §8). Three new live nodes, same zero-seed/live-write-only/Decision-gated discipline as `Contract`/`Blueprint`/`CutoverCriterion`: `Hazard` (Operational — `hazardType` discriminator, new `LOCATED_AT` reuse to `Facility`/`Asset`), `HazardAssessment` (Intelligence — the proactive counterpart to `RCA`; new `ASSESSED_BY` relationship, `score` computed server-side from `likelihood × severity`, never trusted as proposer arithmetic), `EmergencyPlan` (Operational — new `COVERS` reuse to `Facility`). New `api/modules/onboarding/{repo,spec,index}.ts` routes `/onboarding/{hazards,hazard-assessments,emergency-plans}`; new `intelligence/repo.ts` approval branches `hazard-proposal`/`hazard-assessment-proposal`/`emergency-plan-proposal`. Most of the cluster's remaining concepts resolved onto *existing* nodes rather than new ones: `Asset.assetType` vocabulary extended (`HazardousMaterialStore`/`FireSafetySystem`), `Evidence.type` vocabulary extended (`SafetyDataSheet`/`LabReport`/`Drill`), new `CAPA.deviationDueBy`/`deviationReason` (schema-only, alongside the existing `deviationApprovedBy`). New `VERIFIES` (Task→EmergencyPlan) added to "Designed, not yet active" — no live Drill-task generator exists yet. The `Form`/`Question`/`InspectionEvent`/`Observation` execution-capture layer and IoT-sensor-as-`Actor` remain explicitly deferred (`domain-extension.md` §8.5). Verified live: proposed and approved one of each new node against real seeded data (`FAC-1002`), confirmed via direct Cypher; one reject path confirmed no orphan node. No UI yet — same state `Permit` has been in since its own schema landed. |
| 2026-10-04 | Gap #20 (`track.md`) — `ReportSubmission` promoted from "designed, not yet active" to live. `POST /catalog/report-submissions` → pending `Decision {type: 'report-submission-proposal'}` → approval (new `intelligence/repo.ts` branch) creates the node with real `FILED_AGAINST`/`SUBMITTED_TO` edges (both moved out of "Designed, not yet active" into the live Runtime & derived relationships table). `authorityId` is matched directly against a live `Authority`, confirmed real at proposal time by `catalog/spec.ts`'s new `authorityExists` — deliberately not inherited from the Report's own obligation chain, since a filing recipient can differ from the regulation's `ISSUED_BY` authority. New `PATCH /catalog/report-submissions/:id/acknowledge` sets `acknowledgedAt` as a direct write with **no** Decision gate (same shape as `PATCH /execution/tasks/:id`) — acknowledgment is an external fact from the regulator, not an internal reasoning output. Verified live: proposed, approved, and acknowledged `RPTSUB-DEC-REPORTSUB-1791088580768` against `RPT-CPCB-01`/`AUTH-010`; a rejected proposal left no orphan node. |
| 2026-10-04 | Gap #18(d) (`track.md`) — new `Warranty` node (Operational graph), sibling to `Contract` per `domain-extension.md` §7.4(d): same append-and-supersede, Decision-gated propose/approve shape, living in `api/modules/enterprise/{repo,spec,index}.ts` alongside `Contract` (not `onboarding/`, since it's the same subdomain). New `COVERS` (Warranty→Asset) and `WITH_VENDOR` (Warranty→Vendor, reusing `Contract`'s exact edge) relationships; new `intelligence/repo.ts` `warranty-proposal` approval branch. `ABOUT`'s polymorphic-target note and `RESULTED_IN`'s target list both extended. No seed data, no UI — same state `Permit`/`Hazard`/`HazardAssessment`/`EmergencyPlan` are in. Verified live: proposed and approved `WAR-DEC-WARRANTY-1791113667827` against real seeded `AST-029`/`VEN-002`, confirmed `COVERS`/`WITH_VENDOR` via direct Cypher; a rejected second proposal left no orphan node. (c) `Permit`/License write path and (f) `Role` enrichment remain open in Gap #18. |
| 2026-10-04 | Gap #18(c) (`track.md`) — `Permit` promoted from "designed, not yet active" to live, same day as `Warranty` (d) above. `POST /enterprise/permits` → pending `Decision {type: 'permit-proposal'}` → approval (`intelligence/repo.ts`'s `permit-proposal` branch) creates the node with real `ISSUED_BY`/`COVERS`/`COVERED_BY_CONSENT` edges (all three moved out of "Designed, not yet active"). One Decision type regardless of `instrumentType` — the six WINAIM concepts were already collapsed onto one node (2026-10-03), so there's one proposal shape to match, not the `permit-proposal`/`license-proposal` pair `domain-extension.md` §7.4(c) originally sketched before that collapse. Same append-and-supersede discipline as `Contract`/`Warranty` — a renewal only `SET`s `supersededBy` on the prior `Permit`. `proposedAssetIds` validated non-empty at proposal time (`enterprise/spec.ts`'s `isValidPermitProposal`), since `COVERED_BY_CONSENT` is required per `graph.md`'s own note. No seed data, no UI — same state `Warranty`/`Hazard` are in. Verified live: proposed and approved `PMT-DEC-PERMIT-1791114274557` against real seeded `AUTH-012`/`LOC-001`/`AST-029`, confirmed all three edges via direct Cypher; a rejected second proposal left no orphan node. Only (f) `Role` enrichment remains open in Gap #18. |
| 2026-11-18 | `applicability.md` §7 step 3 — new `Asset -[:OF_TYPE]-> SubjectType` relationship, the first tenant-side piece of the Applicability design. New agent family `applicability-intelligence` (`agents/agents/applicability-intelligence/index.ts`) observes unclassified `Asset`s and proposes a `SubjectType` match (or `"none"`) via a `subject-type-proposal` Decision; approval (`intelligence/repo.ts`'s new branch) writes `OF_TYPE` only on a real match, else `RESULTED_IN` the `Asset` itself — the documented-absence outcome `applicability.md` §6 already expects for assets like `Fire System`/`Borewell` with no matching seeded `SubjectType` yet. `ABOUT`'s polymorphic-target note and `RESULTED_IN`'s target list both extended. No new API route — per `architecture.md:59`'s agents-never-call-the-API rule, the agent runs as its own `DB_NAME`-targeted process via the existing `agents/index.ts <name>` entrypoint. Verified live against `grc-tenant-orchid`: all 19 assets observed and proposed in one run, re-run observed 0 (idempotency holds); approve-on-match, reject-on-wrong-match, and approve-on-`"none"` all confirmed to write the correct edges. Noted, not fixed here: the local `llama3.1:8b` model doesn't reliably propose `"none"` for the two documented-gap categories (`Fire System`/`Borewell`) — it offers a best-effort candidate instead, which the Level-1 human-review gate exists precisely to catch. |
| 2026-12-19 | `activity-model-plan.md` — new `Activity` node (Knowledge, `:Catalog`) between `Control` and `Task`, closing the gap `.design/reasoning-engine/base-approach.md` identified: nothing today lets two frameworks' Controls resolve to one canonical reusable action. New `REQUIRES_ACTIVITY` (Control→Activity, live — the reuse edge, many Controls to one Activity) and `INSTANCE_OF` (Task→Activity, designed-not-active — no Task exists yet for any obligation-control-matrix board). `Evidence`/`Task -[:IMPLEMENTS]-> Control` unchanged; evidence reuse flows transitively through `Task → Activity`, not a new edge to `Evidence`. Schema decision only — `correlation-intelligence` (the agent that will populate `Activity`) not yet changed; see the plan doc's one open follow-up (whether its existing correlated `IMPLEMENTS` edge is superseded by `Activity` or kept alongside it). |
| 2026-12-19 | `activity-model-plan.md` D6–D9, same day — `correlation-intelligence` (`agents/agents/correlation-intelligence/index.ts`, `agents/tools/graph-write.ts`'s `writeActivityCorrelation`, `agents/tools/graph-read.ts`'s `fetchCorrelationCandidates`) now writes/merges `Activity` instead of a second `IMPLEMENTS` edge (D6) — the 12 live correlated `IMPLEMENTS` edges from the old mechanism were retired (including a confirmed mismatch: Boiler's `AMCI-01` "annual statutory inspection" had been satisfied by `CTRL-ISO-02` "Legal Register Update"). `api/modules/catalog/repo.ts`'s matrix query now derives `reused` from shared `Activity` membership; incidentally fixed a live 500 surfaced in the process — this Neo4j version deprecated `size((pattern))`, switched to `COUNT { (pattern) }`. New one-time backfill `cli/scripts/generate-matrix-activities-and-tasks.ts` (D7/D8): every Control feeding the matrix gets a 1:1 `Activity`; every such Control without an existing Task (55 of 60 — 5 reuse pre-existing `09_Task_Master` Controls) gets a generated `Task` (+ `Schedule` where the Obligation's cadence is Fixed, else `status: 'closed'` dormant, same split the original board already used); every Task — generated or pre-existing — gets `INSTANCE_OF` its Control's Activity, which is what promotes that relationship out of "designed, not yet active" (D4) below. Verified live: re-ran `correlation-intelligence` against real data twice — confirmed 2 genuine merges (Chiller leak-detection log ISO↔ESG; DG Set used-oil manifest ISO↔CPCB), 0 Controls left with more than one `REQUIRES_ACTIVITY` edge, 1 harmless orphaned Activity node from a merged-away private Activity (accepted, not cleaned up — no query traverses *from* `Activity` blindly). |
| 2026-12-19 | `activity-model-plan.md`'s second addendum (D10–D13), same day — real text decomposition, closing the gap that an uncorrelated Control's `Activity.name` was just a copy of its own name. New `Control.sourceText` (D10): the PDF's verbatim `C: ...` text, deterministically backfilled from `.design/reasoning-engine/sample.md` via `cli/scripts/backfill-control-source-text.ts` — positionally matched within each (`SubjectType`, `Framework`) group, **only where the item count matches exactly** (56 of 59 set; 3 groups skipped and logged, a real pre-existing tag-misattribution on a Fire Act obligation and Hazardous Waste Yard/CPCB folding in pre-existing rows, not guessed past). New agent family `activity-resolution-intelligence` (`agents/agents/activity-resolution-intelligence/`) decomposes `sourceText` into `Activity.name` (a real verb-phrase) plus an evidence classification reusing `Task.evidenceMethod`'s existing controlled vocabulary (`Lab`/`Manual Log`/`Mobile`/`IoT`/`Document`, D12 — no new Evidence node, D3/D9 unchanged) and a free-text `Activity.evidenceDescription`; new `Activity.decompositionStatus` (`decomposed`/`low-confidence`) is an explicit state, not inferred from name equality. `api/modules/catalog/repo.ts`'s matrix query and the UI's `MatrixCellContent` (D13) now surface all of it per control. Verified live: 53 of 56 candidates decomposed, 1 left `low-confidence` rather than guessed; Boiler's `CTRL-AA-02` ("Emission test + log") resolved to `Conduct emission test` / `Manual Log` / `Emission test log`, confirmed rendering correctly in the actual running UI via a Playwright screenshot of `/catalog`'s Matrix tab. |
| 2026-12-19 | `activity-model-plan.md`'s third addendum (D14–D17), same day — a user report (`"Conduct same emission test"` on an ISO Activity) surfaced two real bugs, not one: `correlation-intelligence` was reasoning over the paraphrased `Control.description` instead of the richer `sourceText` just backfilled, throwing away the PDF's own "same X"/"(reused)" reuse markers (D14 — fixed, re-run confirmed 4 merges vs. the prior 1–2); and `fetchActivityDecompositionCandidates` keyed candidates by Control rather than Activity, so a merged Activity with two Controls raced — whichever Control's text was reasoned over last silently overwrote the other's name (D15, fixed by grouping). Deterministic `same`/`(reused)` stripping added as a backstop on the LLM's output (D16), and the fix was verified by a full reset-and-rerun (D17) rather than a hand-patch — every live, Control-reachable Activity name checked clean afterward. Operational note recorded in the plan doc, no code change: a long-running `scheduler.ts` process held stale pre-fix code in memory and raced the verification re-run; agent code changes require restarting any long-lived agent process, not just re-invoking on demand. |
| 2026-12-19 | `activity-model-plan.md`'s fourth addendum (D18–D19), same day — the Boiler `CTRL-AA-02`/`CTRL-ISO-01` gap left open by the previous entry was called back as a bug, not accepted, and closed for real. UI: the reuse badge now renders consistently to the left of Control, Activity, and Evidence alike (previously Control-only), with Activity/Evidence each given their own fixed color (fuchsia/rose) — chosen by running the `dataviz` skill's palette validator pairwise against every color already live in the matrix view, keeping the existing blue badge and green control color untouched per explicit instruction. Schema: `fetchCorrelationCandidates` now prefers the already-decomposed Activity's name/evidence over raw `sourceText`/`description` when available (D18) — confirmed both Boiler controls had decomposed to the byte-identical `"Conduct emission test"` / `"Emission test log"` / `"Manual Log"`, yet the LLM re-judging its own output still only scored 0.7, proving the input wasn't the limit. New deterministic pre-pass in `correlation-intelligence` (D19, `fetchExactActivityNameGroups`) merges any two not-yet-linked Activities, scoped to the same asset, whose `decomposed` (never `low-confidence`) names are identical — no LLM call, runs before the LLM loop. Verified live: Boiler's pair now shares one Activity; the pre-pass caught 12 such pairs in one run, not just Boiler's. |
| 2026-12-20 | Framework entitlement + cross-framework compliance landscape, closing the gap flagged when auditing tenant onboarding against `foundation.md` §4 ("entitlement is data, never a build flag") — provisioning always replayed the full catalog with no way to scope a tenant to a subset of frameworks, and nothing joined a tenant's actual org blueprint to obligations/activities/evidence across frameworks in one view (the pieces — `listObligationMappings`, the catalog's `getObligationControlMatrix`, flat `Evidence`/`EvidencePackage` lists — existed independently but weren't stitched together). New `Tenant.applicableFrameworks: string[]` (registry db, entitlement data — empty/absent means unrestricted, the same default every pre-existing tenant already has); catalog replay at provision/sync time is unchanged (full catalog always loaded, canonical and untouched per §1) — the list is a read-time scope, not an ingest filter, evaluated by the new `GET /onboarding/compliance-landscape?frameworks=<csv>` (`api/modules/onboarding/repo.ts`'s `getComplianceLandscape`), which walks `Facility <-[:LOCATED_AT]- Asset -[:OF_TYPE]-> SubjectType <-[:BINDS_TO_TYPE]- Obligation <-[:IMPLEMENTS]- Control -[:REQUIRES_ACTIVITY]-> Activity`, `Task -[:IMPLEMENTS]-> Control <-[:PRODUCED_BY]- Evidence` for a per-control evidence count. No new node or relationship type — `Obligation.tags`'s existing `Framework:<X>` convention (`catalog/repo.ts`'s matrix query) is reused as the filter key, discovered via `tenants/repo.ts`'s `listAvailableFrameworks` (a regex scan of every board's `obligations.csv`, not a new reference node, since board folder and framework tag are independent per the matrix's own comment). An asset bound to no obligation, or one outside the selected frameworks, still appears with `obligations: []` rather than disappearing — documented absence, not a dropped row. New `GET /tenants/frameworks` (discovery) and `PATCH /tenants/:name/frameworks` (the "add/change later" path, validated against the same discovered set) sit alongside `POST /tenants`'s now-optional `applicableFrameworks`. Verified live against the real `orchid` tenant: unfiltered landscape returned all 3 facilities with real Obligation→Control chains; filtering to a framework none of `orchid`'s currently-bound obligations carry correctly zeroed the obligation rows while keeping every asset visible; `PATCH .../frameworks` round-tripped and rejected an unknown framework name with a 400 naming the bad value and the valid set. |
| 2026-12-20 | `Activity` promoted from dev-DB-only to real catalog data, closing two bugs found live in the compliance-landscape view above: (1) the landscape was showing realized `Evidence` node count (near-always 0 — most seeded `Evidence` is synthetic per-`Incident`, not yet wired to the newer obligation-control-matrix `Task`s) with no *required*-evidence text at all, reading as "nothing needed"; (2) every tenant provisioned through `POST /tenants` had zero `Activity` nodes, because `generate-matrix-activities-and-tasks.ts`/`correlation-intelligence`/`activity-resolution-intelligence` (`activity-model-plan.md` D6–D19) had only ever been run by hand against the dev DB, never against a tenant's own database, and `catalog-sync.ts` had no feed file for `Activity` at all. Considered and rejected: re-running that LLM pipeline per tenant at provisioning — `Activity` is `:Catalog`-labeled (Knowledge domain, the 2026-12-19 entries above), so regenerating it per tenant would re-pay the same LLM reasoning cost on identical Controls and risks two tenants decomposing the same Control's evidence differently, directly contradicting §1's "one master, many synced copies." Fixed structurally instead: new `Activity` entry in `cli/semantic-contract/contracts/v2.ts` (props: `evidenceMethod`/`evidenceDescription`/`decompositionStatus`, no `rels` — the many-Controls-to-one-Activity fan-in can't be a single-FK `rels` entry); new one-time `cli/scripts/export-activities-to-catalog-feed.ts` reads the already-decomposed `Activity` nodes out of the dev DB and writes `activities.csv` + `edges/control_activity.csv` into every board whose own `controls.csv` references a linked `Control` (duplicated harmlessly across boards where an `Activity` is already shared, same tolerance `Framework:<X>` tag reuse already has); `catalog-sync.ts`'s `FILENAME_TO_ENTITY_TYPE`/`FILENAME_TO_EDGE_DEF` now recognize both filenames, so every tenant gets `Activity` for free through the exact replay mechanism that already carries `Control`/`Obligation`/`Regulation` — no code change needed in `provisionTenant`/`syncTenantCatalog` itself. API: `getComplianceLandscape` now also returns `evidenceDescription`/`decompositionStatus` per control (gated on `decomposed`, same rule `catalog/repo.ts`'s `MatrixCellContent` already follows); UI renders "Evidence required: `<description>` (`<method>`)" as its own line, with the realized count as a separate "`N` on file" badge, never merged into one. Verified live: ran the export against the dev DB (12–17 activities per board, cross-board reuse intact — e.g. CPCB's `CTRL-AA-02` sharing `ACT-ISO-01` with the ISO board); re-synced `grc-tenant-orchid` and confirmed 143 of its controls now resolve real `Activity` data with `evidenceCount: 0` correctly distinct from "no evidence required." |
