What you're describing is one of the most important reasoning capabilities Vyra needs: cross-framework semantic resolution and reuse of existing compliance activities.

The agent must do more than extract entities, identify obligations, and classify them. It must understand the relationship between newly encountered text and knowledge that already exists in the graph.

In your example:

- CPCB requires an emission test.
- ISO requires environmental aspect evaluation.
- The ISO control says `Aspect register + same emission test`.
- The phrase `same emission test` refers to an activity already identified under CPCB.
- The agent must resolve that reference to the existing activity, not create another activity.

This is not merely NER. It involves several capabilities working together:

1. Document understanding
2. Semantic extraction
3. Coreference and reference resolution
4. Entity resolution
5. Ontology and taxonomy classification
6. Knowledge graph correlation
7. Confidence-based graph updates

I would design this as a dedicated GRC Knowledge Ingestion and Reasoning Pipeline within Vyra.

# 1. First, establish the fundamental data model

Before designing the agent, there is an important architectural distinction to establish.

Your current model has:

`Framework → Requirement → Control → Task → Evidence`

I recommend introducing a reusable entity called ActivityDefinition.

Why?

Because a Control and an Activity are not the same thing.

| Entity             | Meaning                                                     | Example                                   |
| ------------------ | ----------------------------------------------------------- | ----------------------------------------- |
| Requirement        | What must be complied with                                  | Stack emissions must remain within limits |
| Control            | What the organization implements to satisfy the requirement | Stack Emission Monitoring                 |
| ActivityDefinition | What operational action is performed                        | Conduct emission test                     |
| Task               | An instance of an activity that needs to be executed        | Conduct monthly boiler emission test      |
| Evidence           | Proof that an activity was performed                        | Emission test report                      |

This separation is essential to achieving activity reuse.

## Recommended relationship model

Framework / Requirement

CPCB Requirement

IMPLEMENTED_BY

Control

Stack Emission Monitoring

REQUIRES_ACTIVITY

Reusable definition

ActivityDefinition

Conduct Emission Test

Task instance 1

CPCB monthly execution

Task instance 2

ISO annual execution

PRODUCES

Evidence

Emission Test Report / Log

The two obligations can reuse one ActivityDefinition while retaining separate compliance mappings, execution schedules, and evidence requirements.

Importantly, reuse does not mean that one monthly execution automatically satisfies the annual ISO obligation. The execution must meet the requirements of both mappings.

# 2. The proposed agent architecture

I would not build one large LLM agent that reads the entire document and directly writes to Neo4j.

Instead, use a pipeline of specialized reasoning agents, supported by deterministic services.

## Vyra — Knowledge Ingestion Pipeline

1. Document Understanding Agent

   Reads documents, tables, matrices, structured text, and unstructured content.

   Output: normalized document segments
2. Semantic Extraction Agent

   Extracts obligations, controls, activities, assets, frequency, evidence, and qualifiers.

   Output: semantic representations
3. Reference Resolution Agent

   Resolves words such as "same", "above", "previously defined", "reused", and "as applicable".

   Output: resolved references
4. Entity Resolution Agent

   Searches existing graph entities and determines whether extracted entities already exist.

   Output: canonical entity matches or new entity candidates
5. Ontology Classification Agent

   Assigns ontology types, taxonomy paths, and semantic relationships.

   Output: classified graph entities
6. Compliance Correlation Agent

   Correlates requirements, controls, activities, assets, schedules, and evidence across frameworks.

   Output: cross-framework relationships
7. Graph Validation Agent

   Checks duplicates, relationship integrity, conflicts, confidence, and provenance before committing changes.

   Output: validated graph changes

Vyra Knowledge Graph

Canonical entities + relationships + provenance

The agents should share a common ontology, graph retrieval service, entity registry, and reasoning context. They should not independently invent their own entity definitions.

# 3. How the agent should interpret your example

Let's walk through the actual reasoning process.

## Step 1 — Read and segment the input

The agent receives the following matrix:

| Asset  | Framework | Obligation                               | Control                              |
| ------ | --------- | ---------------------------------------- | ------------------------------------ |
| Boiler | CPCB      | Stack emissions within limits [Monthly]  | Emission test + log                  |
| Boiler | ISO       | Environmental aspects evaluated [Annual] | Aspect register + same emission test |

The first task is to understand that each row/cell is a separate compliance context, not necessarily a separate set of activities.

The agent should preserve the original text and its source location.

## Step 2 — Semantic extraction

The Semantic Extraction Agent produces an intermediate representation.

For CPCB:

```
{
  "framework": "CPCB",
  "asset": "Boiler",
  "obligation": {
    "text": "Stack emissions within limits",
    "frequency": "Monthly",
    "type": "EmissionCompliance"
  },
  "controls": [
    {
      "text": "Emission test + log",
      "activities": [
        "Conduct emission test",
        "Maintain emission log"
      ]
    }
  ]
}
```

For ISO:

```
{
  "framework": "ISO",
  "asset": "Boiler",
  "obligation": {
    "text": "Environmental aspects evaluated",
    "frequency": "Annual",
    "type": "EnvironmentalAspectEvaluation"
  },
  "controls": [
    {
      "text": "Aspect register + same emission test",
      "activities": [
        "Maintain environmental aspect register",
        {
          "text": "same emission test",
          "reference_type": "EXISTING_ACTIVITY"
        }
      ]
    }
  ]
}
```

Notice something important:

The extraction agent must not immediately convert every phrase into a new ActivityDefinition.

It should preserve unresolved references as references.

This avoids premature entity creation.

## Step 3 — Reference resolution

This is where the interesting reasoning happens.

The Reference Resolution Agent encounters:

`Aspect register + same emission test`

It must understand:

- "Aspect register" is a new activity or documentation action.
- "Same emission test" is a reference to an already mentioned activity.
- The most relevant antecedent is the CPCB control's "Emission test".
- The word "same" indicates identity/reuse, not merely similarity.

The agent performs a contextual search:

| Candidate             | Source        | Semantic relevance                 |
| --------------------- | ------------- | ---------------------------------- |
| Conduct emission test | CPCB / Boiler | Exact activity match               |
| Maintain emission log | CPCB / Boiler | Related, but not the same activity |
| Measure stack height  | CPCB / Boiler | Different activity                 |

Resolved reference

`same emission test` → Existing ActivityDefinition: `Conduct emission test`

This is a form of anaphora resolution combined with semantic entity linking.

The agent should consider the following types of references:

| Reference expression     | Expected interpretation                              |
| ------------------------ | ---------------------------------------------------- |
| Same emission test       | Reuse existing activity                              |
| As above                 | Resolve to previous applicable entity                |
| Existing inspection      | Search existing inspection activities                |
| Reused                   | Explicit reuse indication                            |
| As per CPCB              | Resolve relevant CPCB requirement/control            |
| Same evidence            | Reuse existing evidence definition                   |
| Annual inspection (same) | Reuse activity, preserve applicable schedule context |

Not all these expressions should be resolved identically. For example, "as per CPCB" may reference a requirement or procedure rather than an activity.

## Step 4 — Entity resolution against the graph

Now the agent queries Vyra's existing graph.

It should search for an ActivityDefinition matching:

`Conduct emission test`

The search should have multiple stages:

1. Exact name and alias lookup.
2. Normalized text matching.
3. Full-text or lexical search.
4. Vector similarity retrieval.
5. Semantic comparison using an LLM.

For example:

| Existing graph entity     | Match type           | Decision                   |
| ------------------------- | -------------------- | -------------------------- |
| Conduct emission test     | Exact semantic match | Reuse                      |
| Stack emission monitoring | Related concept      | Do not merge automatically |
| Emission log maintenance  | Related activity     | Separate entity            |
| Stack height measurement  | Different activity   | Separate entity            |

Important: Vector similarity is candidate retrieval, not proof of identity.

The agent must distinguish:

- Same activity expressed differently.
- Similar activities that are operationally different.
- Activities that are part of a larger activity.
- Activities that are related but independently executable.

For example:

`Conduct emission test` and `Monitor stack emissions` might be related, but they should not automatically become the same entity.

## Step 5 — Ontology and taxonomy classification

Once the activity is resolved, the agent assigns its canonical ontology type.

| Extracted phrase                | Ontology class      | Action                       |
| ------------------------------- | ------------------- | ---------------------------- |
| Stack emissions within limits   | Requirement         | Create/link                  |
| Emission test + log             | Control description | Create/link Control          |
| Emission test                   | ActivityDefinition  | Reuse                        |
| Emission log                    | ActivityDefinition  | Create/link                  |
| Environmental aspects evaluated | Requirement         | Create/link                  |
| Aspect register                 | ActivityDefinition  | Create/link                  |
| Same emission test              | Reference           | Resolve to existing activity |
| Boiler                          | Asset               | Reuse                        |

The classification agent should also assign taxonomy paths.

For example:

```
Activity
└── Environmental Monitoring
    └── Emissions Monitoring
        └── Stack Emission Testing
```

This activity classification is independent of the framework that requires it.

That is the key to cross-framework reuse.

# 4. How the final graph should look

After processing both CPCB and ISO, the graph should contain one canonical emission-testing activity.

## Cross-framework activity reuse

CPCB

Stack emissions within limits

Monthly

ISO

Environmental aspects evaluated

Annual

Control A

Emission Monitoring

Control B

Aspect Evaluation

One canonical entity

ActivityDefinition

Conduct Emission Test

activity_id: ACT-EMISSION-001

Activity mapping

CPCB Control → ACT-EMISSION-001

Activity mapping

ISO Control → ACT-EMISSION-001

Additional activity

Maintain Environmental Aspect Register

Separate activity required by the ISO control.

The graph now knows that two frameworks require the same underlying activity.

It can also identify that the activity is associated with the same physical asset.

# 5. The reasoning mechanisms required

I would implement these as distinct capabilities rather than relying on one generic LLM prompt.

| Capability              | Technology / approach                 | Purpose                                              |
| ----------------------- | ------------------------------------- | ---------------------------------------------------- |
| Document understanding  | LLM + document parser                 | Understand tables and narrative                      |
| NER                     | Transformer/LLM extraction            | Identify assets, frameworks, obligations, activities |
| Relation extraction     | LLM + schema constraints              | Identify relationships                               |
| Coreference resolution  | Contextual LLM                        | Resolve "same", "above", "it", etc.                  |
| Entity resolution       | Search + embeddings + reranking       | Find existing graph entities                         |
| Taxonomy classification | Hierarchical classification + LLM     | Assign semantic categories                           |
| Ontology mapping        | Schema-constrained LLM                | Map extracted concepts to graph labels               |
| Deduplication           | Entity resolution + graph constraints | Prevent duplicate entities                           |
| Graph reasoning         | Cypher + graph traversal              | Identify dependencies and reuse                      |
| Validation              | Rules engine + LLM review             | Verify consistency and confidence                    |

One design principle: use the LLM for interpretation and ambiguity resolution, but use deterministic services for identity management, validation, and graph mutations.

# 6. Confidence-based reasoning

The agent should never silently make every decision.

I recommend confidence scoring at the individual decision level.

For example:

| Decision                           | Confidence | Action                                      |
| ---------------------------------- | ---------- | ------------------------------------------- |
| Identify Boiler as Asset           | 99%        | Auto-resolve                                |
| Identify CPCB as Framework         | 99%        | Auto-resolve                                |
| Identify emission test as Activity | 98%        | Auto-classify                               |
| Resolve "same emission test"       | 99%        | Auto-link, if source context is unambiguous |
| Match existing ActivityDefinition  | 97%        | Auto-reuse, subject to policy               |
| Classify activity taxonomy         | 95%        | Auto-classify                               |

These are illustrative scores, not actual model outputs.

I would use three decision bands:

- High confidence: Automatically resolve and commit.
- Medium confidence: Retrieve additional context or request human approval.
- Low confidence: Preserve as unresolved; do not create a canonical relationship.

A critical detail: confidence should be attached to individual assertions, not to the entire document. The agent might be certain about the asset and framework but uncertain about the activity reference.

# 7. Recommended graph schema extensions

Your existing Vyra Graph Schema v6 already has the main regulatory, control, execution, asset, and evidence layers.

I would extend it rather than redesign it.

| Node               | Status            | Purpose                                            |
| ------------------ | ----------------- | -------------------------------------------------- |
| Framework          | Existing          | CPCB, ISO                                          |
| Requirement        | Existing          | Regulatory obligation                              |
| Control            | Existing          | Compliance mechanism                               |
| Asset              | Existing          | Boiler, Chiller                                    |
| Task               | Existing          | Executable work instance                           |
| Schedule           | Existing          | Execution frequency                                |
| Evidence           | Existing          | Proof of execution                                 |
| ActivityDefinition | New               | Reusable activity definition                       |
| ActivityMapping    | New / optional    | Associates activities with controls and frameworks |
| Concept            | New / optional    | Canonical semantic concepts and synonyms           |
| SourceAssertion    | New / recommended | Records extracted facts and their provenance       |

Recommended relationships:

```
(:Control)-[:REQUIRES_ACTIVITY]->(:ActivityDefinition)

(:ActivityDefinition)-[:HAS_TAXONOMY]->
(:Concept)

(:Task)-[:INSTANCE_OF]->
(:ActivityDefinition)

(:Task)-[:EXECUTES]->(:Control)

(:Task)-[:APPLIES_TO]->(:Asset)

(:Task)-[:SCHEDULED_BY]->(:Schedule)

(:Task)-[:PRODUCES]->(:Evidence)

(:ActivityDefinition)-[:HAS_ALIAS]->
(:Concept)
```

For framework traceability:

```
(:Requirement)-[:IMPLEMENTED_BY]->(:Control)

(:Control)-[:REQUIRES_ACTIVITY]->(:ActivityDefinition)
```

For reuse, both CPCB and ISO Controls point to the same ActivityDefinition.

I would also preserve source references:

```
(:SourceAssertion)-[:ASSERTS]->(:ActivityDefinition)

(:SourceAssertion)-[:EXTRACTED_FROM]->(:Document)
```

This allows Vyra to explain exactly why an activity was created, linked, or reused.

# 8. Agent orchestration: how I would implement it

I recommend a combination of deterministic orchestration and specialized LLM reasoning.

Do not make every stage an autonomous agent. Some are better implemented as tools or services.

| Component               | Implementation                    |
| ----------------------- | --------------------------------- |
| Document parser         | Deterministic service             |
| Semantic extraction     | LLM agent                         |
| Reference resolution    | LLM agent + context retrieval     |
| Entity resolution       | Search service + LLM reranker     |
| Taxonomy classification | LLM + taxonomy classifier         |
| Ontology validation     | Deterministic rules engine        |
| Graph correlation       | Cypher + reasoning agent          |
| Graph write             | Controlled graph mutation service |

The orchestration should work like this:

```
INPUT DOCUMENT
      |
      v
DOCUMENT PARSER
      |
      v
SEMANTIC EXTRACTION
      |
      v
ENTITY CANDIDATES
      |
      v
REFERENCE RESOLUTION
      |
      v
EXISTING GRAPH RETRIEVAL
      |
      v
ENTITY RESOLUTION
      |
      v
ONTOLOGY + TAXONOMY MAPPING
      |
      v
CROSS-FRAMEWORK CORRELATION
      |
      v
GRAPH VALIDATION
      |
      v
APPROVAL / AUTO-APPROVAL
      |
      v
NEO4J GRAPH MUTATION
```

The important architectural decision is that the agent must query the existing knowledge graph during ingestion, not just after ingestion.

Otherwise, it will continuously create duplicates.

# 9. A reusable intermediate representation

I strongly recommend having all agents communicate through a common intermediate representation (IR).

For example:

```
{
  "source": {
    "document_id": "DOC-001",
    "asset": "Boiler",
    "framework": "ISO"
  },
  "requirement": {
    "text": "Environmental aspects evaluated",
    "frequency": "ANNUAL"
  },
  "control": {
    "text": "Aspect register + same emission test"
  },
  "activities": [
    {
      "name": "Maintain Environmental Aspect Register",
      "entity_type": "ActivityDefinition",
      "resolution": "CREATE"
    },
    {
      "name": "Conduct Emission Test",
      "entity_type": "ActivityDefinition",
      "resolution": "REUSE",
      "reference_expression": "same emission test",
      "resolved_entity_id": "ACT-EMISSION-001",
      "resolution_reason": "Explicit reference to an existing activity"
    }
  ]
}
```

This representation becomes the contract between your agents.

It also provides a way to inspect, audit, replay, and debug agent decisions without examining every LLM conversation.

# 10. An additional capability: Detect implicit reuse

Your example uses the explicit word "same".

But eventually Vyra should also handle cases where the user does not explicitly say "same".

Consider:

| CPCB                        | ISO                                |
| --------------------------- | ---------------------------------- |
| Conduct stack emission test | Perform stack emission measurement |
| Maintain emission log       | Record emission readings           |

Here, the agent must infer possible equivalence based on semantics, operational intent, asset, measurement type, and expected output.

I would distinguish four relationships:

| Relationship    | Meaning                          | Graph treatment           |
| --------------- | -------------------------------- | ------------------------- |
| SAME_AS         | Identical activity               | Reuse canonical entity    |
| SIMILAR_TO      | Similar but not proven identical | Link, don't merge         |
| SUB_ACTIVITY_OF | One activity is part of another  | Hierarchical relationship |
| DEPENDS_ON      | One activity requires another    | Dependency relationship   |

This distinction is extremely important. Otherwise, an overly aggressive deduplication agent will merge activities that are operationally different.

For example, stack emission testing and stack height measurement may both relate to stack monitoring, but they are not the same activity.

# 11. My recommendation: build a dedicated Knowledge Reasoning Engine

I would make this a core Vyra platform capability, not an isolated ingestion feature.

# Vyra Knowledge Reasoning Engine

Proposed platform subsystem

Read

Understand documents, tables, and context.

Interpret

Extract semantics, intent, and references.

Correlate

Resolve existing entities and cross-framework relationships.

Classify

Apply ontology, taxonomy, and canonical identities.

Validate

Check consistency, provenance, and confidence.

Learn

Improve entity resolution through approved mappings and feedback.

## 12. How I would phase the implementation

I would build it in this order:

| Phase | Capability                                       | Priority |
| ----- | ------------------------------------------------ | -------- |
| 1     | Document parsing and semantic extraction         | P0       |
| 2     | Ontology classification                          | P0       |
| 3     | Canonical entity registry                        | P0       |
| 4     | Reference resolution (same, above, reused, etc.) | P0       |
| 5     | Graph-based entity resolution                    | P0       |
| 6     | Cross-framework correlation                      | P1       |
| 7     | Taxonomy learning and classification             | P1       |
| 8     | Advanced implicit semantic reuse                 | P2       |
| 9     | Feedback-driven model improvement                | P2       |

My strongest recommendation: Build the Canonical Entity Registry and Reference Resolution capabilities early. They are foundational to the quality of everything else.

Without them, Vyra risks becoming a sophisticated document extraction platform that creates thousands of duplicated Controls, Activities, and Evidence definitions.

With them, Vyra can build a genuinely reusable compliance knowledge graph.

The ultimate objective should be:

One organization-wide knowledge model, many regulatory frameworks, reusable controls and activities, and independently traceable compliance obligations.