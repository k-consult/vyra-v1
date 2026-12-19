import { defaultContext, runAgentLoop, reasonWithLLM, Reasoning } from '../../runtime';
import { fetchActivityDecompositionCandidates, ActivityDecompositionCandidate } from '../../tools/graph-read';
import { writeActivityDecomposition } from '../../tools/graph-write';
import { DB } from '../../../lib/graph-db';
import { config } from '../../../lib/config';

// Activity Resolution Intelligence Agent
// Decomposes an Activity's Controls' combined source text (activity-model-plan.md
// D10's backfilled Control.sourceText) into a real Activity name and an evidence
// classification — e.g. "Emission test + log" -> activityName "Conduct emission
// test", evidenceMethod "Manual Log". A different job from correlation-intelligence
// (which compares two Controls' text for cross-framework reuse): this one resolves
// what an already-identified Activity (1:1 from ingestion, or merged by a confirmed
// correlation) actually is, no comparison involved.
// Autonomy: central-tier, no Decision gate (D11) — same precedent as
// correlation-intelligence and the SubjectType registry. The confidence threshold
// (graph-write.ts's writeActivityDecomposition) is the only gate.

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri, user: config.db.twin.user, password: config.db.twin.password,
});

// Deterministic backstop (D16), not just a prompt instruction the local model can
// forget: a source phrase like "same emission test" or "same AMC visit (reused)" is
// the PDF authors' own reuse marker, pointing at an action named elsewhere — never
// part of the action's own name. Left in, it produces a nonsensical "Conduct same
// emission test" even when the agent correctly identifies the right core verb.
const REFERENCE_WORDS = /\b(the\s+)?same\s+/gi;
const PARENTHETICAL_REUSE = /\s*\(reused\)\s*/gi;
const cleanActivityName = (name: string): string =>
    name.replace(REFERENCE_WORDS, '').replace(PARENTHETICAL_REUSE, '').trim();

export const run = async (): Promise<void> => {
    const ctx = defaultContext();
    ctx.agentId = 'activity-resolution-intelligence-agent';

    await runAgentLoop<ActivityDecompositionCandidate>(ctx.agentId, {
        observe: fetchActivityDecompositionCandidates,

        reason: (candidate): Promise<Reasoning> => {
            const texts = candidate.sourceTexts.map((t, i) => `${i + 1}. "${t}"`).join('\n');
            return reasonWithLLM(
                `One or more compliance controls describe the same underlying action, in this source text:\n${texts}\n\n` +
                `This text typically names one core compliance action (e.g. a test, measurement, inspection) plus ` +
                `the record kept as proof it was done (e.g. "+ log", "+ certificate", "+ manifest"). Some of these ` +
                `phrases use a reference marker — "same X" or "(reused)" — meaning that text points back at the ` +
                `*other* source text(s) listed above, describing one shared action, not a second different one.\n\n` +
                `Extract:\n` +
                `1. The core action as a short imperative verb-phrase (e.g. "Conduct emission test"), independent ` +
                `of which framework requires it and WITHOUT the words "same" or "reused" — name the action itself, ` +
                `never the reference marker pointing at it.\n` +
                `2. How the proof is captured — pick exactly one of: Lab, Manual Log, Mobile, IoT, Document.\n` +
                `3. A short phrase naming the specific evidence artifact (e.g. "Emission test log").\n\n` +
                `Be strict about the evidenceMethod: use "Manual Log" only for a handwritten/paper log, "Document" ` +
                `for a certificate/register/manifest/report, "Lab" only when a lab test report is explicitly named.`,
                `"activityName": short imperative verb-phrase (no "same"/"reused"), "evidenceMethod": one of "Lab"|"Manual Log"|"Mobile"|"IoT"|"Document", "evidenceDescription": short phrase`
            );
        },

        act: async (candidate, reasoning) => {
            await writeActivityDecomposition(
                candidate.activityId,
                {
                    activityName: reasoning.activityName ? cleanActivityName(reasoning.activityName) : undefined,
                    evidenceMethod: reasoning.evidenceMethod,
                    evidenceDescription: reasoning.evidenceDescription,
                },
                { confidence: reasoning.confidence, rationale: reasoning.rationale, agentId: ctx.agentId }
            );
        },

        verify: async (candidate) => {
            const raw: any = await db().fetch(
                `MATCH (act:Activity {id: $activityId}) RETURN act.decompositionStatus IS NOT NULL AS linked`,
                { activityId: candidate.activityId }
            );
            const row = Array.isArray(raw) ? raw[0] : raw;
            return Boolean(row?.linked);
        },
    });
};
