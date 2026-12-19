import { DB } from '../../lib/graph-db';
import { config } from '../../lib/config';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

// "Uncontrolled" — no Control implements this Obligation yet, AND no Decision
// already proposed for it — the Control check alone isn't enough for idempotency,
// since a Control only exists after approval (Control:AgentProposed). Without the
// Decision check, continuous polling would re-observe and re-reason over the same
// Obligation every cycle forever. Same no-Decision guard the other three fetchers
// below already use.
export const fetchObligations = async (regulationId?: string) => {
    const cypher = regulationId
        ? `MATCH (reg:Regulation {id: $id})<-[:BELONGS_TO]-(:Clause)<-[:DEFINED_BY]-(req:Obligation)
           WHERE NOT (req)<-[:IMPLEMENTS]-(:Control) AND NOT (:Decision)-[:ABOUT]->(req)
           RETURN properties(req) AS obligation`
        : `MATCH (req:Obligation)
           WHERE NOT (req)<-[:IMPLEMENTS]-(:Control) AND NOT (:Decision)-[:ABOUT]->(req)
           RETURN properties(req) AS obligation LIMIT 100`;
    const args = regulationId ? { id: regulationId } : {};
    const raw: any = await db().fetch(cypher, args);
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.obligation).filter(Boolean);
};

export const fetchControlsForObligation = async (obligationId: string) => {
    const cypher = `
        MATCH (req:Obligation {id: $id})<-[:IMPLEMENTS]-(ctl:Control)
        RETURN properties(ctl) AS control
    `;
    const raw: any = await db().fetch(cypher, { id: obligationId });
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.control).filter(Boolean);
};

// Signals not yet reasoned about — no Decision ABOUT them yet. Joined with the
// emitting Asset (context: category/complianceAreaId) and any auto-created Task
// (HAS_TASK, written live by the events sink when the asset is covered) so the
// agent can tell "covered asset, follow-up already scheduled" from "coverage gap".
export const fetchUnassessedSignals = async () => {
    const cypher = `
        MATCH (s:Signal)
        WHERE NOT (:Decision)-[:ABOUT]->(s)
        OPTIONAL MATCH (s)-[:EMITTED_BY]->(ast:Asset)
        OPTIONAL MATCH (s)-[:HAS_TASK]->(tsk:Task)
        RETURN properties(s) AS signal, properties(ast) AS asset, collect(DISTINCT tsk.id) AS taskIds
        LIMIT 100
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.signal).map((r: any) => ({
        ...r.signal,
        asset: r.asset ?? null,
        taskIds: (r.taskIds ?? []).filter(Boolean),
    }));
};

// Findings with no Risk scoring them yet, AND no Decision already proposed for them —
// the Risk check alone isn't enough for idempotency, since a Risk only exists after
// approval (like Control:AgentProposed / Finding:AgentProposed); without the Decision
// check a re-run before approval would re-observe and re-reason over the same Finding
// every time. Same no-Decision filter fetchUnassessedSignals already uses. Joined with
// the Finding's Control (via AGAINST) for reasoning context.
export const fetchUnscoredFindings = async () => {
    const cypher = `
        MATCH (f:Finding)
        WHERE NOT (:Risk)-[:RAISED_BY]->(f) AND NOT (:Decision)-[:ABOUT]->(f)
        OPTIONAL MATCH (f)-[:AGAINST]->(ctl:Control)
        RETURN properties(f) AS finding, properties(ctl) AS control
        LIMIT 100
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.finding).map((r: any) => ({ ...r.finding, control: r.control ?? null }));
};

// Incidents whose Evidence hasn't been bundled into an EvidencePackage yet, AND has no
// Decision already proposed for it — same no-Decision idempotency guard as
// fetchUnscoredFindings, since the EvidencePackage only exists after approval. There is no
// direct Incident -> EvidencePackage edge in the schema — the real path is
// Incident -[:HAS_TASK]-> Task <-[:PRODUCED_BY]- Evidence. allCapasVerified walks the same
// Incident -> Finding -> RCA -> CAPA chain cli/scripts/generate-assurance-seed.ts already
// proved (checked against Verification via CLOSES), computed here off live graph state
// instead of CSV joins — the deterministic posture fact, not left to the LLM.
export const fetchUnbundledEvidenceIncidents = async () => {
    const cypher = `
        MATCH (inc:Incident)-[:HAS_TASK]->(tsk:Task)<-[:PRODUCED_BY]-(ev:Evidence)
        WHERE NOT (ev)-[:PART_OF]->(:EvidencePackage) AND NOT (:Decision)-[:ABOUT]->(inc)
        WITH inc, collect(DISTINCT properties(ev)) AS evidence
        OPTIONAL MATCH (inc)-[:HAS_FINDING]->(:Finding)-[:ANALYSED_BY]->(:RCA)-[:REQUIRES_CAPA]->(capa:CAPA)
        WITH inc, evidence, collect(DISTINCT capa.id) AS capaIds
        OPTIONAL MATCH (capa2:CAPA)<-[:CLOSES]-(:Verification) WHERE capa2.id IN capaIds
        WITH inc, evidence, capaIds, collect(DISTINCT capa2.id) AS verifiedCapaIds
        RETURN properties(inc) AS incident, evidence, size(capaIds) AS capaCount,
               (size(capaIds) > 0 AND size(capaIds) = size(verifiedCapaIds)) AS allCapasVerified
        LIMIT 50
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.incident).map((r: any) => ({
        ...r.incident,
        capaCount: Number(r.capaCount ?? 0),
        evidence: r.evidence ?? [],
        allCapasVerified: Boolean(r.allCapasVerified),
    }));
};

// Read-back of an agent family's own approve/reject history — the concrete
// insertion point for Gap #17's learning-from-overrides loop. Duplicated here
// rather than imported from api/modules/intelligence/repo.ts, per this codebase's
// cross-workspace isolation convention (agents never import from api/).
export const fetchAgreementRate = async (agentId: string): Promise<{ approved: number; rejected: number; agreementRate: number | null }> => {
    // d.overridden (subject-type-proposal only, so far) counts as disagreement, not
    // agreement, despite status staying 'approved' — same adjustment as
    // api/modules/intelligence/repo.ts's GET_AGREEMENT_RATES, duplicated per this
    // file's existing cross-workspace isolation convention (see note above).
    const cypher = `
        MATCH (d:Decision {agentId: $agentId})
        WHERE d.status IN ['approved', 'rejected'] AND d.origin = 'agent'
        RETURN sum(CASE WHEN d.status = 'approved' AND NOT coalesce(d.overridden, false) THEN 1 ELSE 0 END) AS approved,
               sum(CASE WHEN d.status = 'rejected' OR coalesce(d.overridden, false) THEN 1 ELSE 0 END) AS rejected
    `;
    const raw: any = await db().fetch(cypher, { agentId });
    const row = Array.isArray(raw) ? raw[0] : raw;
    const approved = Number(row?.approved ?? 0);
    const rejected = Number(row?.rejected ?? 0);
    const total = approved + rejected;
    return { approved, rejected, agreementRate: total > 0 ? approved / total : null };
};

// Allowlist of graph reads an agent's reasonWithTools() loop may call mid-reasoning —
// the LLM chooses a tool by name and supplies args, but can only ever reach a plain
// function already defined here, never arbitrary code (agents/runtime/index.ts's
// reasonWithTools). Starts with the one control-intelligence needs; extend as other
// families adopt multi-turn reasoning.
export const TOOL_REGISTRY: Record<string, (args: any) => Promise<any>> = {
    fetchControlsForObligation: (args: { obligationId: string }) => fetchControlsForObligation(args.obligationId),
};

// Assets with no OF_TYPE edge yet, AND no Decision already proposed for them —
// same no-Decision idempotency guard every other fetcher in this file uses, since
// OF_TYPE is only written on approval (applicability.md §7 step 3).
export const fetchUnclassifiedAssets = async () => {
    const cypher = `
        MATCH (a:Asset)
        WHERE NOT (a)-[:OF_TYPE]->(:SubjectType) AND NOT (:Decision)-[:ABOUT]->(a)
        RETURN properties(a) AS asset
        LIMIT 100
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.asset).filter(Boolean);
};

// SubjectType rows that can bind at Asset level — Site/Organization bind at
// Facility/Organisation instead (applicability.md §3), so an Asset classification
// prompt must only offer the candidates that are actually valid for it.
export const fetchAssetSubjectTypes = async () => {
    const cypher = `
        MATCH (st:SubjectType {bindsAt: 'Asset'})
        RETURN properties(st) AS subjectType
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.subjectType).filter(Boolean);
};

export interface CorrelationCandidate {
    subjectTypeId: string;
    subjectTypeName: string;
    obligationAId: string;
    obligationAText: string;
    controlAId: string;
    controlAName: string;
    controlADescription: string;
    frameworkA: string;
    obligationBId: string;
    obligationBText: string;
    controlBId: string;
    controlBName: string;
    controlBDescription: string;
    frameworkB: string;
}

// Candidate pairs for correlation-intelligence (control-matrix-plan.md §4): two
// Obligations bound to the same SubjectType, sourced from two different frameworks
// (the Framework:<X> tag — control-matrix-plan.md D6), whose Controls aren't already
// linked to a shared Activity (activity-model-plan.md D6). o1.id < o2.id keeps each
// unordered pair to one row. Idempotency is implicit, not a separate guard: once a
// pair is confirmed, the new shared-Activity edges remove it from this result set on
// the next run (same shape as every other fetcher's "not already resolved" filter in
// this file) — an unconfirmed pair simply reappears and is re-reasoned, which is an
// accepted cost at this data volume, not a gap (no Decision node exists for this job
// to guard against re-observation with, per control-matrix-plan.md D3's
// no-Decision-gate design).
// Prefers the already-decomposed Activity's clean name + evidence (D18) over
// Control.sourceText (D14) over the paraphrased Control.description — each a
// strictly cleaner signal than the last. D18 closes a real recall gap found live:
// Boiler's CPCB/ISO emission-test pair scored only ~0.25 confidence reading the raw
// "Emission test + log" vs "Aspect register + same emission test" (too much
// unrelated noise — the aspect register, the log) — the SAME pair, compared via its
// already-decomposed Activity text ("Conduct emission test — produces: Emission
// test log" on both sides), is a dramatically easier comparison for a small local
// model. Falls back through the chain where decomposition hasn't run yet (a fresh
// ingest) or sourceText is unset (the 3 skipped backfill groups, or any Control
// outside the matrix boards).
export const fetchCorrelationCandidates = async (): Promise<CorrelationCandidate[]> => {
    const cypher = `
        MATCH (o1:Obligation)-[:BINDS_TO_TYPE]->(st:SubjectType)<-[:BINDS_TO_TYPE]-(o2:Obligation)
        WHERE o1.id < o2.id
        MATCH (c1:Control)-[:IMPLEMENTS]->(o1)
        MATCH (c2:Control)-[:IMPLEMENTS]->(o2)
        WHERE NOT (c1)-[:REQUIRES_ACTIVITY]->(:Activity)<-[:REQUIRES_ACTIVITY]-(c2)
        OPTIONAL MATCH (c1)-[:REQUIRES_ACTIVITY]->(act1:Activity) WHERE act1.decompositionStatus = 'decomposed'
        OPTIONAL MATCH (c2)-[:REQUIRES_ACTIVITY]->(act2:Activity) WHERE act2.decompositionStatus = 'decomposed'
        WITH st, o1, o2, c1, c2, act1, act2,
             [t IN o1.tags WHERE t STARTS WITH 'Framework:'][0] AS fw1,
             [t IN o2.tags WHERE t STARTS WITH 'Framework:'][0] AS fw2
        WHERE fw1 IS NOT NULL AND fw2 IS NOT NULL AND fw1 <> fw2
        RETURN st.id AS subjectTypeId, st.name AS subjectTypeName,
               o1.id AS obligationAId, o1.name AS obligationAText,
               c1.id AS controlAId, c1.name AS controlAName,
               coalesce(act1.name + ' — produces: ' + act1.evidenceDescription, c1.sourceText, c1.description) AS controlADescription, fw1 AS frameworkA,
               o2.id AS obligationBId, o2.name AS obligationBText,
               c2.id AS controlBId, c2.name AS controlBName,
               coalesce(act2.name + ' — produces: ' + act2.evidenceDescription, c2.sourceText, c2.description) AS controlBDescription, fw2 AS frameworkB
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.subjectTypeId);
};

export const traceForward = async (regulationId: string) => {
    const cypher = `
        MATCH path = (:Regulation {id: $id})<-[:BELONGS_TO]-(:Clause)<-[:DEFINED_BY]-(:Obligation)<-[:IMPLEMENTS]-(:Control)
        RETURN path LIMIT 50
    `;
    const raw: any = await db().fetch(cypher, { id: regulationId });
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.path).filter(Boolean);
};

export interface ActivityDecompositionCandidate {
    activityId: string;
    sourceTexts: string[];
}

// Candidates for activity-resolution-intelligence (activity-model-plan.md's second
// addendum, D11/D15): grouped by *Activity*, not by Control — a Control-keyed
// candidate caused a real race once correlation-intelligence had already merged two
// Controls onto one Activity (D5/D6): both Controls' rows pointed at the same
// Activity, and whichever was reasoned over last won, silently overwriting
// whichever name came first. Grouping here means an already-merged Activity is
// decomposed exactly once, from every one of its Controls' sourceText together, so
// the agent can settle on one coherent canonical name instead of a last-write-wins
// race. decompositionStatus is an explicit property rather than inferring "not yet
// decomposed" from act.name === c.name, so an Activity that genuinely deserves the
// same name as its Control isn't re-reasoned over forever.
export const fetchActivityDecompositionCandidates = async (): Promise<ActivityDecompositionCandidate[]> => {
    const cypher = `
        MATCH (c:Control)-[:REQUIRES_ACTIVITY]->(act:Activity)
        WHERE act.decompositionStatus IS NULL
        WITH act, collect(DISTINCT c.sourceText) AS sourceTexts
        WHERE any(t IN sourceTexts WHERE t IS NOT NULL)
        RETURN act.id AS activityId, [t IN sourceTexts WHERE t IS NOT NULL] AS sourceTexts
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.activityId);
};

export interface ExactActivityNameGroup {
    subjectTypeId: string;
    name: string;
    controlIds: string[];
}

// Deterministic merge candidates (activity-model-plan.md D19) — found live: two
// Controls can independently decompose (D11) to the byte-identical Activity name
// for the SAME asset (e.g. both "Conduct emission test" for Boiler) without ever
// being confirmed as a correlation pair, because the LLM comparison in
// fetchCorrelationCandidates stays genuinely uncertain even reading clean,
// already-decomposed text. Exact-string identity on *already-decomposed* (never
// 'low-confidence') names, scoped to one asset, is a far stronger and cheaper
// signal than asking the model to re-judge text it already produced itself —
// this needs no LLM call at all. Scoped to decompositionStatus = 'decomposed'
// specifically: a 'low-confidence' Activity's leftover D7 name is just a copy of
// its own Control's name and coincidentally matching another Control's name there
// would be noise, not a real signal.
export const fetchExactActivityNameGroups = async (): Promise<ExactActivityNameGroup[]> => {
    const cypher = `
        MATCH (c:Control)-[:REQUIRES_ACTIVITY]->(act:Activity {decompositionStatus: 'decomposed'})
        MATCH (c)-[:IMPLEMENTS]->(:Obligation)-[:BINDS_TO_TYPE]->(st:SubjectType)
        WITH st.id AS subjectTypeId, toLower(act.name) AS normName, act.name AS name,
             collect(DISTINCT act.id) AS activityIds, collect(DISTINCT c.id) AS controlIds
        WHERE size(activityIds) > 1
        RETURN subjectTypeId, name, controlIds
    `;
    const raw: any = await db().fetch(cypher, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.subjectTypeId);
};
