import * as R from 'ramda';
import { spawn } from 'child_process';
import * as path from 'path';
import { DB } from '../../../lib/graph-db';
import { config } from '../../../lib/config';
import log from '../../../lib/log';
import * as domain from './domain';
import { listTenants } from '../tenants/repo';
import { upsertSubjectTypeSeedRow } from './subject-type-seed';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

// No :Catalog label filter — a Regulation/Control is real regardless of which feed
// wrote it (catalog-sync vs the legacy grc pipeline). Filtering on :Catalog was the
// bug that made this domain's read side silently drop data in local dev.
const LIST_REGULATIONS = `
    MATCH (n:Regulation)
    RETURN properties(n) AS regulation
    ORDER BY n.name
`;

const LIST_CLAUSES = `
    MATCH (n:Clause)
    RETURN properties(n) AS clause
    ORDER BY n.clauseRef
`;

const LIST_OBLIGATIONS = `
    MATCH (n:Obligation)
    RETURN properties(n) AS obligation
    ORDER BY n.name
`;

const LIST_CONTROLS = `
    MATCH (n:Control)
    RETURN properties(n) AS control
    ORDER BY n.name
`;

const LIST_AGENT_PROPOSED_CONTROLS = `
    MATCH (n:Control:AgentProposed)
    RETURN properties(n) AS control
    ORDER BY n.createdAt DESC
`;

const LIST_AUTHORITIES = `
    MATCH (n:Authority)
    RETURN properties(n) AS authority
    ORDER BY n.name
`;

const LIST_JURISDICTIONS = `
    MATCH (n:Jurisdiction)
    RETURN properties(n) AS jurisdiction
    ORDER BY n.name
`;

const LIST_COMPLIANCE_AREAS = `
    MATCH (n:ComplianceArea)
    RETURN properties(n) AS complianceArea
    ORDER BY n.name
`;

const LIST_SUBJECT_TYPES = `
    MATCH (n:SubjectType)
    RETURN properties(n) AS subjectType
    ORDER BY n.name
`;

const LAST_SYNCED_AT = `
    MATCH (n)
    WHERE n.syncedAt IS NOT NULL
    RETURN max(n.syncedAt) AS lastSyncedAt
`;

const REGULATION_HISTORY = `
    MATCH (target:Regulation {id: $id})
    MATCH (r:Regulation)
    WHERE r.id = target.id OR r.id = target.supersededBy OR r.supersededBy = target.id
    RETURN properties(r) AS regulation
    ORDER BY r.catalogVersion
`;

// OPTIONAL on both Control and Report — CPCB's chain is the first real exercise of
// an Obligation with no Control, and separately of REQUIRES_FILING. Neither should
// hide an obligation from the chain view: a missing Control is "documented absence"
// (foundation.md §2), and a missing Report is correct for the 5 internal-NC-log-only
// CPCB obligations (see convert-cpcb-seed.ts) — both must render, not disappear.
const TRACE_FORWARD = `
    MATCH (reg:Regulation {id: $id})
                 <-[:BELONGS_TO]-(cls:Clause)
                 <-[:DEFINED_BY]-(obl:Obligation)
    OPTIONAL MATCH (obl)<-[:IMPLEMENTS]-(ctl:Control)
    OPTIONAL MATCH (obl)-[:REQUIRES_FILING]->(rpt:Report)
    OPTIONAL MATCH (obl)-[:BINDS_TO_TYPE]->(st:SubjectType)
    RETURN
        properties(reg) AS regulation,
        properties(cls) AS clause,
        properties(obl) AS obligation,
        properties(ctl) AS control,
        properties(rpt) AS report,
        properties(st) AS subjectType
    LIMIT 200
`;

export const listRegulations = async (currentOnly = false) => {
    const raw: any = await db().fetch(LIST_REGULATIONS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    const regulations = rows.map((r: any) => r.regulation).filter(Boolean);
    return currentOnly ? regulations.filter(domain.isCurrent) : regulations;
};

export const listClauses = async () => {
    const raw: any = await db().fetch(LIST_CLAUSES, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.clause).filter(Boolean);
};

export const listObligations = async () => {
    const raw: any = await db().fetch(LIST_OBLIGATIONS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.obligation).filter(Boolean);
};

export const listObligationsWithoutControl = async () => {
    const [obligations, controls] = await Promise.all([listObligations(), listControls()]);
    return obligations.filter((obligation: any) => !domain.hasImplementingControl(obligation, controls));
};

export const listControls = async () => {
    const raw: any = await db().fetch(LIST_CONTROLS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.control).filter(Boolean);
};

export const listAgentProposedControls = async () => {
    const raw: any = await db().fetch(LIST_AGENT_PROPOSED_CONTROLS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.control).filter(Boolean);
};

export const listAuthorities = async () => {
    const raw: any = await db().fetch(LIST_AUTHORITIES, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.authority).filter(Boolean);
};

export const listJurisdictions = async () => {
    const raw: any = await db().fetch(LIST_JURISDICTIONS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.jurisdiction).filter(Boolean);
};

export const listComplianceAreas = async () => {
    const raw: any = await db().fetch(LIST_COMPLIANCE_AREAS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.complianceArea).filter(Boolean);
};

export const listSubjectTypes = async (includeRetired = false) => {
    const raw: any = await db().fetch(LIST_SUBJECT_TYPES, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    const subjectTypes = rows.map((r: any) => r.subjectType).filter(Boolean);
    return includeRetired ? subjectTypes : subjectTypes.filter((st) => !domain.isRetired(st));
};

export interface AddSubjectTypeInput {
    id: string;
    name: string;
    bindsAt: string;
    description?: string;
}

const SUBJECT_TYPE_EXISTS = `MATCH (st:SubjectType {id: $id}) RETURN count(st) > 0 AS subjectTypeExists`;
export const subjectTypeExists = async (id: string): Promise<boolean> => {
    const raw: any = await db().fetch(SUBJECT_TYPE_EXISTS, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return Boolean(row?.subjectTypeExists);
};

// MERGE, not CREATE (graph-spine §5) — idempotent on retry even though the id
// collision case itself is rejected earlier, by spec.ts's subjectTypeExists check.
const ADD_SUBJECT_TYPE = `
    MERGE (st:SubjectType {id: $id})
    ON CREATE SET
        st.name = $name,
        st.bindsAt = $bindsAt,
        st.description = $description,
        st.status = 'active',
        st.createdAt = datetime(),
        st.version = 1
    RETURN properties(st) AS subjectType
`;

// SubjectType is replicated into every tenant's own database at provisioning time
// (catalog-sync.ts's CSV replay) rather than read live from the central database at
// query time — Obligation.BINDS_TO_TYPE and Asset.OF_TYPE both join against
// SubjectType in the same single Cypher statement as the tenant's own Asset/Obligation
// data (onboarding/repo.ts's LIST_OBLIGATION_MAPPINGS, agents/tools/graph-read.ts's
// fetchAssetSubjectTypes), which Neo4j can only do within one database. A central-only
// write is therefore invisible everywhere a tenant reads SubjectType — this fans the
// same idempotent write out to every currently-registered tenant database so an
// admin-added type is classifiable immediately, not just visible centrally.
const replicateToTenants = async (cypher: string, params: Record<string, unknown>): Promise<void> => {
    const tenants = await listTenants();
    await Promise.all(tenants.map((tenant: any) => DB.get(tenant.database, {
        uri: config.db.twin.uri,
        user: config.db.twin.user,
        password: config.db.twin.password,
    }).exec(cypher, params)));
};

export const addSubjectType = async (input: AddSubjectTypeInput) => {
    const params = {
        id: input.id,
        name: input.name,
        bindsAt: input.bindsAt,
        description: input.description ?? '',
    };
    const raw: any = await db().exec(ADD_SUBJECT_TYPE, params);
    const row = Array.isArray(raw) ? raw[0] : raw;
    await replicateToTenants(ADD_SUBJECT_TYPE, params);
    upsertSubjectTypeSeedRow({ ...params, status: 'active' });
    return row?.subjectType;
};

export interface UpdateSubjectTypeInput {
    name: string;
    description?: string;
    bindsAt?: string;
}

// id stays immutable always. bindsAt ("Category" in the UI) was immutable always too
// until 2026-11-22 — spec.ts's isValidSubjectTypeUpdate gates a bindsAt change behind
// a zero-usage check (same instinct as retire: a category change on a row still
// bound to real Obligations/Assets would silently strand those references).
// coalesce($bindsAt, st.bindsAt) leaves the category untouched when the caller isn't
// changing it — $bindsAt is null, not a value, on a plain name/description edit.
const UPDATE_SUBJECT_TYPE = `
    MATCH (st:SubjectType {id: $id})
    SET st.name = $name, st.description = $description, st.bindsAt = coalesce($bindsAt, st.bindsAt)
    RETURN properties(st) AS subjectType
`;

export const updateSubjectType = async (id: string, input: UpdateSubjectTypeInput) => {
    const params = { id, name: input.name, description: input.description ?? '', bindsAt: input.bindsAt ?? null };
    const raw: any = await db().exec(UPDATE_SUBJECT_TYPE, params);
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row?.subjectType) throw new Error(`SubjectType not found: ${id}`);
    // A tenant provisioned before this id existed simply has no matching row to SET —
    // MATCH affecting zero rows is not an error, so no per-tenant existence check here.
    await replicateToTenants(UPDATE_SUBJECT_TYPE, params);
    // upsertSubjectTypeSeedRow's patch must omit bindsAt entirely when unchanged —
    // unlike the Cypher side, it has no coalesce; passing bindsAt: null here would
    // write the literal string "null" into the CSV.
    upsertSubjectTypeSeedRow({
        id,
        name: input.name,
        description: input.description ?? '',
        ...(input.bindsAt ? { bindsAt: input.bindsAt } : {}),
    });
    return row.subjectType;
};

// Retire, never delete (subtype-registry-plan.md decision 4) — a hard delete would
// orphan every BINDS_TO_TYPE/OF_TYPE edge pointing at this row.
const RETIRE_SUBJECT_TYPE = `
    MATCH (st:SubjectType {id: $id})
    SET st.status = 'retired'
    RETURN properties(st) AS subjectType
`;

export const retireSubjectType = async (id: string) => {
    const raw: any = await db().exec(RETIRE_SUBJECT_TYPE, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row?.subjectType) throw new Error(`SubjectType not found: ${id}`);
    await replicateToTenants(RETIRE_SUBJECT_TYPE, { id });
    upsertSubjectTypeSeedRow({ id, status: 'retired' });
    return row.subjectType;
};

const SUBJECT_TYPE_OBLIGATION_USAGE = `
    MATCH (st:SubjectType {id: $id})
    OPTIONAL MATCH (obl:Obligation)-[:BINDS_TO_TYPE]->(st)
    RETURN count(DISTINCT obl) AS obligationCount, collect(DISTINCT obl.id) AS obligationIds
`;

const TENANT_SUBJECT_TYPE_ASSET_USAGE = `
    MATCH (a:Asset)-[:OF_TYPE]->(:SubjectType {id: $id})
    RETURN count(a) AS assetCount
`;

// Assets live in per-tenant Neo4j databases, not the catalog database, so the
// OF_TYPE count isn't a single query — loop every registered tenant's own database
// and sum. Required before any retire decision (subtype-registry-plan.md decision 5):
// retiring a SubjectType still in use would silently break obligation mapping or
// tenant classification for whoever's using it.
export const getSubjectTypeUsage = async (id: string) => {
    const raw: any = await db().fetch(SUBJECT_TYPE_OBLIGATION_USAGE, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;

    const tenants = await listTenants();
    const assetsByTenant = await Promise.all(tenants.map(async (tenant: any) => {
        const tenantDb = DB.get(tenant.database, {
            uri: config.db.twin.uri,
            user: config.db.twin.user,
            password: config.db.twin.password,
        });
        const tenantRaw: any = await tenantDb.fetch(TENANT_SUBJECT_TYPE_ASSET_USAGE, { id });
        const tenantRow = Array.isArray(tenantRaw) ? tenantRaw[0] : tenantRaw;
        return { tenantId: tenant.id, assetCount: tenantRow?.assetCount ?? 0 };
    }));

    return {
        obligationCount: row?.obligationCount ?? 0,
        obligationIds: row?.obligationIds ?? [],
        assetCount: assetsByTenant.reduce((sum, t) => sum + t.assetCount, 0),
        assetsByTenant: assetsByTenant.filter((t) => t.assetCount > 0),
    };
};

export const getLastSyncedAt = async () => {
    const raw: any = await db().fetch(LAST_SYNCED_AT, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows[0]?.lastSyncedAt ?? null;
};

export const getRegulationHistory = async (regulationId: string) => {
    const raw: any = await db().fetch(REGULATION_HISTORY, { id: regulationId });
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.map((r: any) => r.regulation).filter(Boolean);
};

export const traceForward = async (regulationId: string) => {
    const raw: any = await db().fetch(TRACE_FORWARD, { id: regulationId });
    return Array.isArray(raw) ? raw : [raw];
};

const CLAUSE_EXISTS = `MATCH (c:Clause {id: $id}) RETURN count(c) > 0 AS clauseExists`;
export const clauseExists = async (id: string): Promise<boolean> => {
    const raw: any = await db().fetch(CLAUSE_EXISTS, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return Boolean(row?.clauseExists);
};

const REPORT_EXISTS = `MATCH (r:Report {id: $id}) RETURN count(r) > 0 AS reportExists`;
export const reportExists = async (id: string): Promise<boolean> => {
    const raw: any = await db().fetch(REPORT_EXISTS, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return Boolean(row?.reportExists);
};

const AUTHORITY_EXISTS = `MATCH (a:Authority {id: $id}) RETURN count(a) > 0 AS authorityExists`;
export const authorityExists = async (id: string): Promise<boolean> => {
    const raw: any = await db().fetch(AUTHORITY_EXISTS, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return Boolean(row?.authorityExists);
};

export interface ProposeObligationInput {
    proposedBy: string;
    clauseId: string;
    proposedName: string;
    proposedObligationType?: string;
    proposedMandatory?: string;
}

// Writes only a pending Decision — never an Obligation directly, same append-and-
// supersede discipline as Regulation/Contract. The real Obligation node is created
// only on approval, via intelligence/repo.ts's catalog-obligation-proposal branch.
// This is the "Manual Entry" ingestion channel (foundation.md §1's channel-
// uniformity requirement) — document-upload/AI extraction is Phase 4, once a real
// regulatory-intelligence agent exists to interpret unstructured text.
const PROPOSE_OBLIGATION = `
    MERGE (d:Decision {id: $id})
    ON CREATE SET
        d += $props,
        d.decidedAt = datetime(),
        d.status = 'pending',
        d.origin = 'human'
    WITH d
    MATCH (cls:Clause {id: $clauseId})
    MERGE (d)-[:ABOUT]->(cls)
    RETURN properties(d) AS decision
`;

export const proposeObligation = async (input: ProposeObligationInput) => {
    const id = `DEC-OBLIGATION-${Date.now()}`;
    const raw: any = await db().exec(PROPOSE_OBLIGATION, {
        id,
        clauseId: input.clauseId,
        props: {
            type: 'catalog-obligation-proposal',
            rationale: `Human-proposed obligation under clause ${input.clauseId}`,
            agentId: input.proposedBy,
            autonomyLevel: 0,
            confidence: 1,
            proposedBy: input.proposedBy,
            proposedName: input.proposedName,
            proposedObligationType: input.proposedObligationType ?? 'UNKNOWN',
            proposedMandatory: input.proposedMandatory ?? 'N',
            clauseId: input.clauseId,
        },
    });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return { decision: row?.decision };
};

const LIST_REPORT_SUBMISSIONS = `
    MATCH (rs:ReportSubmission)
    RETURN properties(rs) AS reportSubmission
    ORDER BY rs.submittedAt DESC
`;

export const listReportSubmissions = async () => {
    const raw: any = await db().fetch(LIST_REPORT_SUBMISSIONS, {});
    const rows = Array.isArray(raw) ? raw : [raw];
    return rows.filter((r: any) => r?.reportSubmission).map((r: any) => r.reportSubmission);
};

export interface ProposeReportSubmissionInput {
    proposedBy: string;
    reportId: string;
    authorityId: string;
    periodCovered: string;
    submittedAt?: string;
}

// Writes only a pending Decision — never a ReportSubmission directly, same
// discipline as Obligation/Contract/Hazard above. The real node is created on
// approval by intelligence/repo.ts's report-submission-proposal branch.
// authorityId is carried as a plain proposed value, not resolved here — it can
// legitimately differ from the Report's own obligation's ISSUED_BY authority
// (graph.md's ReportSubmission entry), so there is nothing to MATCH against on
// the Report side; spec.ts's authorityExists already confirms it's real.
const PROPOSE_REPORT_SUBMISSION = `
    MERGE (d:Decision {id: $id})
    ON CREATE SET
        d += $props,
        d.decidedAt = datetime(),
        d.status = 'pending',
        d.origin = 'human'
    WITH d
    MATCH (rpt:Report {id: d.reportId})
    MERGE (d)-[:ABOUT]->(rpt)
    RETURN properties(d) AS decision
`;

export const proposeReportSubmission = async (input: ProposeReportSubmissionInput) => {
    const id = `DEC-REPORTSUB-${Date.now()}`;
    const raw: any = await db().exec(PROPOSE_REPORT_SUBMISSION, {
        id,
        props: {
            type: 'report-submission-proposal',
            rationale: `Human-proposed filing of Report "${input.reportId}" for period "${input.periodCovered}"`,
            agentId: input.proposedBy,
            autonomyLevel: 0,
            confidence: 1,
            proposedBy: input.proposedBy,
            reportId: input.reportId,
            authorityId: input.authorityId,
            periodCovered: input.periodCovered,
            submittedAt: input.submittedAt ?? new Date().toISOString(),
        },
    });
    const row = Array.isArray(raw) ? raw[0] : raw;
    return { decision: row?.decision };
};

// Direct write, no Decision gate — acknowledgment is an external fact received
// from the regulator, not an internal reasoning output to ratify. Same shape as
// execution/repo.ts's updateTaskStatus (PATCH /execution/tasks/:id): a factual
// state update on an already-real node, not a proposal.
const ACKNOWLEDGE_REPORT_SUBMISSION = `
    MATCH (rs:ReportSubmission {id: $id})
    SET rs.acknowledgedAt = datetime()
    RETURN properties(rs) AS reportSubmission
`;

export const acknowledgeReportSubmission = async (id: string) => {
    const raw: any = await db().exec(ACKNOWLEDGE_REPORT_SUBMISSION, { id });
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!row?.reportSubmission) throw new Error(`ReportSubmission not found: ${id}`);
    return row.reportSubmission;
};

// Asset-Type x Framework matrix (control-matrix-plan.md §5) — the Framework:<X> tag
// (D6) groups by matrix column independently of which board/authority actually wrote
// the Obligation, so Fire System's content (authored under the `fire` board, not
// `cpcb`) still lands in the CPCB column. One row per Obligation-Control pair; a
// Control counts as reused from another framework when its Activity
// (activity-model-plan.md D6) has more than one Control pointing at it — the
// Obligation's own IMPLEMENTS edge is never touched by correlation-intelligence, so
// reuse is read off the shared Activity, not the Control-Obligation edge itself.
const MATRIX_ROWS = `
    MATCH (o:Obligation)-[:BINDS_TO_TYPE]->(st:SubjectType {bindsAt: 'Asset'})
    MATCH (c:Control)-[:IMPLEMENTS]->(o)
    OPTIONAL MATCH (c)-[:REQUIRES_ACTIVITY]->(act:Activity)
    OPTIONAL MATCH (act)<-[:REQUIRES_ACTIVITY]-(otherControl:Control)-[:IMPLEMENTS]->(otherObligation:Obligation)
    WHERE otherControl <> c
    WITH st, o, c, act,
         [t IN o.tags WHERE t STARTS WITH 'Framework:'][0] AS framework,
         CASE WHEN act IS NOT NULL THEN COUNT { (act)<-[:REQUIRES_ACTIVITY]-(:Control) } > 1 ELSE false END AS controlReused,
         collect(DISTINCT CASE WHEN otherObligation IS NULL THEN NULL
             ELSE [t IN otherObligation.tags WHERE t STARTS WITH 'Framework:'][0] END) AS otherFrameworksRaw
    WITH st, o, c, act, framework, controlReused,
         [f IN otherFrameworksRaw WHERE f IS NOT NULL AND f <> framework] AS reusedFrameworks
    WHERE framework IS NOT NULL
    RETURN st.id AS subjectTypeId, st.name AS subjectTypeName, framework AS framework,
           o.id AS obligationId, o.name AS obligationName,
           o.frequencyUnit AS cadenceUnit, o.frequencyInterval AS cadenceInterval, o.cadenceRaw AS cadenceRaw,
           c.id AS controlId, c.name AS controlName, controlReused AS controlReused, reusedFrameworks AS reusedFrameworks,
           act.name AS activityName, act.evidenceMethod AS evidenceMethod,
           act.evidenceDescription AS evidenceDescription, act.decompositionStatus AS decompositionStatus
    ORDER BY st.name, framework, o.name, c.name
`;

export const getObligationControlMatrix = async () => {
    const raw: any = await db().fetch(MATRIX_ROWS, {});
    const rows = Array.isArray(raw) ? raw : [raw];

    const toCell = (obligationRows: any[]) => ({
        obligationId: obligationRows[0].obligationId,
        obligationName: obligationRows[0].obligationName,
        cadence: {
            unit: obligationRows[0].cadenceUnit,
            interval: obligationRows[0].cadenceInterval,
            raw: obligationRows[0].cadenceRaw,
        },
        controls: obligationRows.map((r: any) => ({
            controlId: r.controlId,
            controlName: r.controlName,
            reused: Boolean(r.controlReused),
            reusedFrameworks: r.reusedFrameworks ?? [],
            activity: r.activityName ? {
                name: r.activityName,
                evidenceMethod: r.evidenceMethod ?? null,
                evidenceDescription: r.evidenceDescription ?? null,
                decompositionStatus: r.decompositionStatus ?? null,
            } : null,
        })),
    });

    const toFrameworkCells = (frameworkRows: any[]) =>
        R.values(R.mapObjIndexed(toCell, R.groupBy((r: any) => r.obligationId, frameworkRows)));

    const toRow = (subjectTypeRows: any[]) => ({
        subjectTypeId: subjectTypeRows[0].subjectTypeId,
        subjectTypeName: subjectTypeRows[0].subjectTypeName,
        cells: R.mapObjIndexed(toFrameworkCells, R.groupBy((r: any) => r.framework, subjectTypeRows)),
    });

    return R.values(R.mapObjIndexed(toRow, R.groupBy((r: any) => r.subjectTypeId, rows)));
};

// Same cross-framework candidate-pair predicate as agents/tools/graph-read.ts's
// fetchCorrelationCandidates, duplicated rather than imported — agents and api are
// separate workspaces that never import each other's code (this file's existing
// cross-workspace isolation convention). A plain count, not the full candidate
// detail the agent needs to reason over each pair.
const CORRELATION_PENDING_COUNT = `
    MATCH (o1:Obligation)-[:BINDS_TO_TYPE]->(st:SubjectType)<-[:BINDS_TO_TYPE]-(o2:Obligation)
    WHERE o1.id < o2.id
    MATCH (c1:Control)-[:IMPLEMENTS]->(o1)
    MATCH (c2:Control)-[:IMPLEMENTS]->(o2)
    WHERE NOT (c1)-[:IMPLEMENTS]->(o2) AND NOT (c2)-[:IMPLEMENTS]->(o1)
    WITH [t IN o1.tags WHERE t STARTS WITH 'Framework:'][0] AS fw1,
         [t IN o2.tags WHERE t STARTS WITH 'Framework:'][0] AS fw2
    WHERE fw1 IS NOT NULL AND fw2 IS NOT NULL AND fw1 <> fw2
    RETURN count(*) AS pendingCount
`;

export const getCorrelationPendingCount = async (): Promise<number> => {
    const raw: any = await db().fetch(CORRELATION_PENDING_COUNT, {});
    const row = Array.isArray(raw) ? raw[0] : raw;
    return Number(row?.pendingCount ?? 0);
};

const GET_CORRELATION_RUN_STATE = `
    MATCH (r:CorrelationRun {id: 'default'})
    RETURN properties(r) AS run
`;

export interface CorrelationRunState {
    status: 'idle' | 'running';
    startedAt: string | null;
    completedAt: string | null;
    lastCandidateCount: number | null;
    lastConfirmedCount: number | null;
}

const DEFAULT_CORRELATION_RUN_STATE: CorrelationRunState = {
    status: 'idle', startedAt: null, completedAt: null, lastCandidateCount: null, lastConfirmedCount: null,
};

// No row yet means correlation-intelligence has never run against this catalog —
// "documented absence" (foundation.md §2) rendered as a real idle state, not an error.
export const getCorrelationRunState = async (): Promise<CorrelationRunState> => {
    const raw: any = await db().fetch(GET_CORRELATION_RUN_STATE, {});
    const row = Array.isArray(raw) ? raw[0] : raw;
    return row?.run ? { ...DEFAULT_CORRELATION_RUN_STATE, ...row.run } : DEFAULT_CORRELATION_RUN_STATE;
};

const REPO_ROOT = path.resolve(__dirname, '../../../');
const AGENTS_TSCONFIG = path.join(REPO_ROOT, 'agents/tsconfig.json');
const AGENTS_ENTRYPOINT = path.join(REPO_ROOT, 'agents/index.ts');
const TS_NODE_BIN = path.join(REPO_ROOT, 'node_modules/.bin/ts-node');

// Deliberately not api/modules/tenants/repo.ts's runScript — that helper awaits the
// child process's exit (needed there, to report provisioning success/failure
// synchronously). A correlation run reasons over every still-unlinked candidate
// pair with the local LLM and can take minutes; awaiting it here would hold the
// POST /catalog/correlate request open for that long. detached + unref lets the
// child outlive this request; the Matrix UI learns completion by polling
// GET /catalog/correlation-status instead, backed by the agent's own
// CorrelationRun node (graph-write.ts's beginCorrelationRun/endCorrelationRun) —
// the actual overlap guard, not this spawn call.
export const triggerCorrelationRun = (): void => {
    log.info('catalog.repo: spawning correlation-intelligence');
    const child = spawn(TS_NODE_BIN, ['--project', AGENTS_TSCONFIG, AGENTS_ENTRYPOINT, 'correlation-intelligence'], {
        cwd: REPO_ROOT,
        env: process.env,
        detached: true,
        stdio: 'ignore',
    });
    child.unref();
};
