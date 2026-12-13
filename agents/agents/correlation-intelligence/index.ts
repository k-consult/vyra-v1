import * as R from 'ramda';
import { defaultContext, runAgentLoop, reasonWithLLM, Reasoning } from '../../runtime';
import { fetchCorrelationCandidates, CorrelationCandidate } from '../../tools/graph-read';
import { writeCorrelationEdge, beginCorrelationRun, endCorrelationRun } from '../../tools/graph-write';
import { DB } from '../../../lib/graph-db';
import { config } from '../../../lib/config';
import log from '../../../lib/log';

// Correlation Intelligence Agent
// Central-tier catalog correlation (control-matrix-plan.md §4): two Obligations
// bound to the same SubjectType but sourced from different frameworks (CPCB/ISO/
// ESG/AMC-Insurance) often describe the same real-world check — e.g. CPCB's
// "Boiler stack emissions" and ISO's "Boiler environmental aspects... same
// emission test". Confirming that lets one Control's evidence satisfy both
// Obligations instead of the catalog silently carrying duplicate controls.
// Autonomy: central-tier, no Decision gate (D3) — same precedent as the SubjectType
// registry's admin-curated writes. The confidence threshold below is the only gate.

// High bar deliberately — control-matrix-plan.md D3 runs this with no Decision gate
// (central-tier, same as the SubjectType registry), so the threshold is the only
// check standing between a wrong correlation and the live catalog graph. An early
// test run at 0.75 with a softer prompt let through several same-topic-but-
// different-evidence false positives (e.g. a sludge-disposal manifest matched
// against an environmental-aspect register just for sharing "STP") — tightened
// to 0.85 together with the stricter same-evidence framing below.
const CONFIDENCE_THRESHOLD = 0.85;

// Lower number = more authoritative source for which Control stays canonical when
// a match is confirmed — a statutory requirement (CPCB) outranks a voluntary
// certification (ISO), which outranks a disclosure framework (ESG), which outranks
// a non-regulatory vendor/insurer reference (AMC-Insurance). Unknown tags sort last.
const FRAMEWORK_PRIORITY: Record<string, number> = {
    'Framework:CPCB': 0,
    'Framework:ISO': 1,
    'Framework:ESG': 2,
    'Framework:AMC-Insurance': 3,
};
const priorityOf = (framework: string): number => R.defaultTo(99, FRAMEWORK_PRIORITY[framework]);

// --wait mode (ingest.sh only — control-matrix-plan.md §4b) polls for the lock
// instead of skipping, so a sync's freshly-ingested data is guaranteed a
// correlation pass rather than silently missing one because something else
// happened to hold the lock at that moment. Bounded past STALE_AFTER
// (graph-write.ts) so a genuinely wedged lock can't hang ingest.sh forever —
// staleness recovery kicks in on this same poll loop's next attempt.
const WAIT_POLL_MS = 15_000;
const WAIT_TIMEOUT_MS = 35 * 60_000;

interface CanonicalPair {
    controlId: string;
    obligationId: string;
}

// Tell, not ask: the candidate decides its own canonical direction rather than the
// caller inspecting both sides' frameworks and branching.
const canonicalPairOf = (pair: CorrelationCandidate): CanonicalPair =>
    priorityOf(pair.frameworkA) <= priorityOf(pair.frameworkB)
        ? { controlId: pair.controlAId, obligationId: pair.obligationBId }
        : { controlId: pair.controlBId, obligationId: pair.obligationAId };

export const run = async (arg?: string): Promise<void> => {
    const ctx = defaultContext();
    ctx.agentId = 'correlation-intelligence-agent';
    const waitForLock = arg === '--wait';

    // Two triggers exist for this agent — ingest.sh (once, after a full catalog
    // sync) and the Matrix UI's Correlate button (on demand, spawned by the API) —
    // and neither knows about the other. This lock is what actually prevents them
    // from running concurrently; see graph-write.ts's beginCorrelationRun. The
    // button keeps the fast skip-on-conflict behavior (a human can just click
    // again); ingest.sh passes --wait instead, since silently skipping its one
    // correlation pass would leave this sync's new rows uncorrelated indefinitely.
    let lock = await beginCorrelationRun();
    if (!lock.acquired && waitForLock) {
        const deadline = Date.now() + WAIT_TIMEOUT_MS;
        while (!lock.acquired && Date.now() < deadline) {
            log.info(`[${ctx.agentId}] correlation run already in progress (started ${lock.startedAt}) — waiting...`);
            await new Promise(resolve => setTimeout(resolve, WAIT_POLL_MS));
            lock = await beginCorrelationRun();
        }
    }
    if (!lock.acquired) {
        log.info(`[${ctx.agentId}] a correlation run is already in progress (started ${lock.startedAt}) — skipping`);
        return;
    }

    log.info(`[${ctx.agentId}] acquired correlation lock — run starting`);

    let candidateCount = 0;
    let confirmedCount = 0;

    try {
        await runAgentLoop<CorrelationCandidate>(ctx.agentId, {
            observe: async () => {
                const candidates = await fetchCorrelationCandidates();
                candidateCount = candidates.length;
                return candidates;
            },

            reason: (pair): Promise<Reasoning> => reasonWithLLM(
                `Two compliance obligations are bound to the same regulated asset type ("${pair.subjectTypeName}"), ` +
                `sourced from two different frameworks. Decide whether their controls are literally the same evidence-` +
                `gathering act — the same test, measurement, log, inspection, or document — such that collecting it ` +
                `once would satisfy both obligations.\n\n` +
                `Be strict. Sharing an asset or a general topic is NOT enough: an emissions test and a maintenance ` +
                `visit on the same boiler are different checks; a sludge-disposal manifest and an environmental-` +
                `aspect register for the same STP are different checks. Only answer isMatch:true, with confidence ` +
                `above 0.85, when you are confident the exact same evidence source is being described twice. ` +
                `Otherwise answer isMatch:false with confidence below 0.5, even if the two controls are related.\n\n` +
                `[${pair.frameworkA}] Obligation: "${pair.obligationAText}"\n` +
                `Control: "${pair.controlAName}" — ${pair.controlADescription}\n\n` +
                `[${pair.frameworkB}] Obligation: "${pair.obligationBText}"\n` +
                `Control: "${pair.controlBName}" — ${pair.controlBDescription}\n\n` +
                `Name the specific evidence source each control collects, then decide if they are the same one.`,
                `"isMatch": boolean`
            ),

            act: async (pair, reasoning) => {
                if (!reasoning.isMatch || reasoning.confidence < CONFIDENCE_THRESHOLD) {
                    log.info(`[${ctx.agentId}] no correlation: ${pair.obligationAId} / ${pair.obligationBId} (confidence ${reasoning.confidence})`);
                    return;
                }
                const canonical = canonicalPairOf(pair);
                await writeCorrelationEdge(canonical.controlId, canonical.obligationId, {
                    confidence: reasoning.confidence,
                    rationale: reasoning.rationale,
                    agentId: ctx.agentId,
                });
                confirmedCount++;
            },

            verify: async (pair) => {
                const canonical = canonicalPairOf(pair);
                const raw: any = await DB.get(config.db.twin.database, {
                    uri: config.db.twin.uri, user: config.db.twin.user, password: config.db.twin.password,
                }).fetch(
                    `MATCH (:Control {id: $controlId})-[r:IMPLEMENTS]->(:Obligation {id: $obligationId}) RETURN r IS NOT NULL AS linked`,
                    { controlId: canonical.controlId, obligationId: canonical.obligationId }
                );
                const row = Array.isArray(raw) ? raw[0] : raw;
                return Boolean(row?.linked);
            },
        });
    } finally {
        await endCorrelationRun({ candidateCount, confirmedCount });
        log.info(`[${ctx.agentId}] run complete — ${candidateCount} candidate pair(s), ${confirmedCount} confirmed`);
    }
};
