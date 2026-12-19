import { DB } from '../../lib/graph-db';
import { config } from '../../lib/config';
import log from '../../lib/log';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

export interface DecisionPayload {
    id: string;
    type: string;
    rationale: string;
    agentId: string;
    autonomyLevel: number;
    confidence: number;
    sourceId: string;
    targetId?: string;
    recommendedControlType?: string;
    proposedLikelihood?: number;
    proposedConsequence?: number;
    proposedRating?: string;
    proposedPosture?: string;
    proposedSubjectTypeId?: string;
}

// (d)-[:ABOUT]->(src): written directly by agents, not the CLI pipeline — not in
// v2.ts's rels (that field only drives CSV-embedded-FK compilation). Documented
// under graph.md's derived/live-write relationships.
export const writeDecision = async (decision: DecisionPayload): Promise<void> => {
    const cypher = `
        MERGE (d:Decision {id: $id})
        ON CREATE SET
            d += $props,
            d.decidedAt = datetime(),
            d.status = 'pending',
            d.origin = 'agent'
        WITH d
        MATCH (src {id: $sourceId})
        MERGE (d)-[:ABOUT]->(src)
    `;
    const { id, sourceId, ...props } = decision;
    try {
        await db().exec(cypher, { id, sourceId, props });
    } catch (err: any) {
        log.error('graph-write: writeDecision failed', err.message);
        throw err;
    }
};

// Reactivates the 2 catalog Tasks whose 13_Schedule_Rules trigger has no live API
// write path of its own (Risk Triggered, AI Triggered) — the other 8 non-Fixed
// tasks (Sensor/Event/Condition-triggered) are reactivated by the live Signal
// ingress instead (see api/modules/operational/repo.ts's CREATE_SIGNAL_AND_TASK).
// Pure graph read/write, no Ollama call — safe to run every scheduler cycle
// without contending for the one shared reasoning model.
//
// Keyed on the Task's own Control via the real Task-[:IMPLEMENTS]->Control<-
// [:AGAINST]-Finding<-[:RAISED_BY]-Risk chain — not on any Risk anywhere in the
// graph — so "elevated entry in the Risk Register" (13_Schedule_Rules' actual
// trigger text) means a risk against the specific control this task implements.
const REACTIVATE_RISK_TRIGGERED = `
    MATCH (t:Task {frequency: 'Risk Triggered', status: 'closed'})-[:IMPLEMENTS]->(ctl:Control)
    MATCH (ctl)<-[:AGAINST]-(:Finding)<-[:RAISED_BY]-(r:Risk)
    WHERE r.residualRating IN ['Critical', 'High']
    WITH DISTINCT t
    SET t.status = 'open', t.lastTriggeredAt = datetime()
    RETURN count(t) AS reactivated
`;

// A new :AgentProposed node created since a task's last trigger is a reasonable,
// non-fabricated proxy for "AI/ML anomaly detection on the compliance knowledge
// graph" (13_Schedule_Rules' actual trigger text) — string-matching Signal types
// to that free text would be a fabricated correspondence between two vocabularies
// that were never designed together.
const REACTIVATE_AI_TRIGGERED = `
    MATCH (t:Task {frequency: 'AI Triggered', status: 'closed'})
    MATCH (proposed) WHERE proposed:AgentProposed
      AND (t.lastTriggeredAt IS NULL OR proposed.createdAt > t.lastTriggeredAt)
    WITH DISTINCT t
    SET t.status = 'open', t.lastTriggeredAt = datetime()
    RETURN count(t) AS reactivated
`;

export const reactivateRiskAndAiTriggeredTasks = async (): Promise<{ riskTriggered: number; aiTriggered: number }> => {
    const riskRaw: any = await db().exec(REACTIVATE_RISK_TRIGGERED, {});
    const aiRaw: any = await db().exec(REACTIVATE_AI_TRIGGERED, {});
    const riskRow = Array.isArray(riskRaw) ? riskRaw[0] : riskRaw;
    const aiRow = Array.isArray(aiRaw) ? aiRaw[0] : aiRaw;
    return { riskTriggered: Number(riskRow?.reactivated ?? 0), aiTriggered: Number(aiRow?.reactivated ?? 0) };
};

// Central-tier catalog correlation (control-matrix-plan.md §4/D3, superseded by
// activity-model-plan.md D6) — admin-curated catalog data, same no-Decision-gate
// precedent as the SubjectType registry: one actor (the agent, confirmed by
// construction via the confidence threshold in correlation-intelligence), nothing
// for a human to check against. Links two Controls (never Obligations directly) to
// one shared Activity — each Control's own IMPLEMENTS→Obligation edge is untouched,
// so reuse is scoped to "same underlying action," not "this Control also satisfies
// that Obligation." Every Control already has its own private 1:1 Activity by the
// time this runs (activity-model-plan.md D7's ingestion-time backfill), so a
// confirmed match always *merges two existing Activities* rather than creating one
// from nothing — whichever side resolves first (coalesce favors A) is kept as the
// canonical node; both Controls' prior REQUIRES_ACTIVITY edges are deleted before
// re-pointing them at it, so a three-way reuse chain (A↔B confirmed, then B↔C)
// converges on one Activity instead of leaving a stale edge to B's now-orphaned
// private node. Provenance lives on the edge itself, since there is no Decision
// node for this job to hang it off.
export const writeActivityCorrelation = async (
    controlAId: string,
    controlBId: string,
    newActivity: { id: string; name: string },
    meta: { confidence: number; rationale: string; agentId: string }
): Promise<void> => {
    const cypher = `
        MATCH (ca:Control {id: $controlAId})
        MATCH (cb:Control {id: $controlBId})
        OPTIONAL MATCH (ca)-[raOld:REQUIRES_ACTIVITY]->(existingA:Activity)
        OPTIONAL MATCH (cb)-[rbOld:REQUIRES_ACTIVITY]->(existingB:Activity)
        WITH ca, cb, raOld, rbOld, coalesce(existingA, existingB) AS existing
        DELETE raOld, rbOld
        MERGE (act:Activity {id: coalesce(existing.id, $newActivityId)})
        ON CREATE SET act.name = $newActivityName, act.createdAt = datetime()
        MERGE (ca)-[ra:REQUIRES_ACTIVITY]->(act)
        SET ra.origin = 'agent-correlated', ra.confidence = $confidence, ra.rationale = $rationale,
            ra.agentId = $agentId, ra.correlatedAt = datetime()
        MERGE (cb)-[rb:REQUIRES_ACTIVITY]->(act)
        SET rb.origin = 'agent-correlated', rb.confidence = $confidence, rb.rationale = $rationale,
            rb.agentId = $agentId, rb.correlatedAt = datetime()
    `;
    await db().exec(cypher, {
        controlAId, controlBId,
        newActivityId: newActivity.id, newActivityName: newActivity.name,
        ...meta,
    });
};

const EVIDENCE_METHODS = new Set(['Lab', 'Manual Log', 'Mobile', 'IoT', 'Document']);

// activity-resolution-intelligence (activity-model-plan.md's second addendum,
// D11/D12, keyed by Activity since D15) — decomposes an Activity's Controls'
// combined sourceText into a real Activity name plus an evidence classification,
// reusing Task.evidenceMethod's existing controlled vocabulary (graph.md) rather
// than a new property. Below the agent's confidence threshold, or an
// evidenceMethod outside the fixed vocabulary: leave Activity.name at its D7
// fallback and evidenceMethod unset, recording 'low-confidence' rather than
// guessing — a documented state, not a silent default. Every Task already
// -[:INSTANCE_OF]-> this Activity gets the same evidenceMethod stamped at the
// same time, closing the "schema only, no data yet" gap graph.md's own
// Task.evidenceMethod entry flagged.
export const writeActivityDecomposition = async (
    activityId: string,
    resolved: { activityName?: string; evidenceMethod?: string; evidenceDescription?: string },
    meta: { confidence: number; rationale: string; agentId: string }
): Promise<void> => {
    const confirmed = meta.confidence >= 0.7 && resolved.activityName && resolved.evidenceMethod && EVIDENCE_METHODS.has(resolved.evidenceMethod);
    const cypher = `
        MATCH (act:Activity {id: $activityId})
        SET act.decompositionStatus = CASE WHEN $confirmed THEN 'decomposed' ELSE 'low-confidence' END,
            act.name = CASE WHEN $confirmed THEN $activityName ELSE act.name END,
            act.evidenceMethod = CASE WHEN $confirmed THEN $evidenceMethod ELSE act.evidenceMethod END,
            act.evidenceDescription = CASE WHEN $confirmed THEN $evidenceDescription ELSE act.evidenceDescription END,
            act.confidence = $confidence, act.rationale = $rationale, act.agentId = $agentId, act.decomposedAt = datetime()
        WITH act
        MATCH (t:Task)-[:INSTANCE_OF]->(act)
        SET t.evidenceMethod = CASE WHEN $confirmed THEN act.evidenceMethod ELSE t.evidenceMethod END
    `;
    await db().exec(cypher, {
        activityId, confirmed,
        activityName: resolved.activityName ?? null,
        evidenceMethod: resolved.evidenceMethod ?? null,
        evidenceDescription: resolved.evidenceDescription ?? null,
        ...meta,
    });
};

// CorrelationRun — singleton run-state (id: 'default'), same idiom as
// TenantBlueprint's singleton — tracking correlation-intelligence's own idle/running
// state so it can never overlap itself, regardless of which of its two triggers
// (ingest.sh step 3, or the Matrix UI's Correlate button via a spawned API child
// process) fired it (control-matrix-plan.md §4). The (r.status <> 'running' OR
// staleness) condition makes acquisition atomic within one Cypher write transaction
// — two near-simultaneous callers can both pass an earlier optimistic read, but only
// one will ever see acquired:true here, which is the actual mutual-exclusion
// guarantee; any API-side pre-check is just a faster-failing UX nicety on top of
// this. STALE_AFTER recovers from a run that died without reaching its own finally
// block (killed process, crash) — real runs finish in minutes at current data
// volumes, so 30 minutes "still running" is a wedged lock, not a slow one; caught
// live on 2026-12-13 when a run genuinely took longer than expected and a second
// trigger correctly deferred, surfacing that there was no way out if one ever truly
// got stuck. Returns the pre-existing startedAt even on failure so a caller can log
// *when* the holder started, not just that one exists.
const STALE_AFTER = 'PT30M';

const BEGIN_CORRELATION_RUN = `
    MERGE (r:CorrelationRun {id: 'default'})
    ON CREATE SET r.status = 'idle'
    WITH r, (r.status <> 'running' OR r.startedAt < datetime() - duration($staleAfter)) AS canAcquire
    SET r.status = CASE WHEN canAcquire THEN 'running' ELSE r.status END,
        r.startedAt = CASE WHEN canAcquire THEN datetime() ELSE r.startedAt END,
        r.completedAt = CASE WHEN canAcquire THEN null ELSE r.completedAt END
    RETURN canAcquire AS acquired, toString(r.startedAt) AS startedAt
`;

export interface BeginCorrelationRunResult {
    acquired: boolean;
    startedAt: string | null;
}

export const beginCorrelationRun = async (): Promise<BeginCorrelationRunResult> => {
    const raw: any = await db().exec(BEGIN_CORRELATION_RUN, { staleAfter: STALE_AFTER });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return { acquired: Boolean(row?.acquired), startedAt: row?.startedAt ?? null };
};

const END_CORRELATION_RUN = `
    MATCH (r:CorrelationRun {id: 'default'})
    SET r.status = 'idle',
        r.completedAt = datetime(),
        r.lastCandidateCount = $candidateCount,
        r.lastConfirmedCount = $confirmedCount
`;

export const endCorrelationRun = async (summary: { candidateCount: number; confirmedCount: number }): Promise<void> => {
    await db().exec(END_CORRELATION_RUN, summary);
};

export const writeFinding = async (finding: { id: string; title: string; severity: string; controlId: string }): Promise<void> => {
    const cypher = `
        MERGE (f:Finding {id: $id})
        ON CREATE SET f += $props, f.detectedAt = datetime(), f.status = 'open'
        WITH f
        MATCH (ctl:Control {id: $controlId})
        MERGE (f)-[:AGAINST]->(ctl)
    `;
    const { id, controlId, ...props } = finding;
    try {
        await db().exec(cypher, { id, controlId, props });
    } catch (err: any) {
        log.error('graph-write: writeFinding failed', err.message);
        throw err;
    }
};
