import { run as runControlIntelligence } from './agents/control-intelligence';
import { run as runSignalIntelligence } from './agents/signal-intelligence';
import { run as runRiskIntelligence } from './agents/risk-intelligence';
import { run as runAssuranceIntelligence } from './agents/assurance';
import { run as runApplicabilityIntelligence } from './agents/applicability-intelligence';
import { run as runCorrelationIntelligence } from './agents/correlation-intelligence';
import { run as runActivityResolutionIntelligence } from './agents/activity-resolution-intelligence';

// Every agent the on-demand entrypoint (index.ts) can resolve by name — `npm run
// dev <name>` or an API-spawned child process (api/modules/tenants/repo.ts,
// api/modules/catalog/repo.ts) always reaches here regardless of scheduling.
export const agents: Record<string, (arg?: string) => Promise<void>> = {
    'control-intelligence': runControlIntelligence,
    'signal-intelligence': runSignalIntelligence,
    'risk-intelligence': runRiskIntelligence,
    'assurance-intelligence': runAssuranceIntelligence,
    'applicability-intelligence': runApplicabilityIntelligence,
    'correlation-intelligence': runCorrelationIntelligence,
    'activity-resolution-intelligence': runActivityResolutionIntelligence,
};

// Subset the continuous scheduler (scheduler.ts) actually runs every cycle —
// correlation-intelligence is deliberately excluded (control-matrix-plan.md §4):
// it's triggered once by ingest.sh and on demand from the Matrix UI's Correlate
// button instead, both going through the agent's own CorrelationRun lock
// (graph-write.ts's beginCorrelationRun/endCorrelationRun) so it can never overlap
// itself regardless of which of those two paths fired it.
const UNSCHEDULED = new Set(['correlation-intelligence']);
export const scheduledAgents: Record<string, (arg?: string) => Promise<void>> =
    Object.fromEntries(Object.entries(agents).filter(([name]) => !UNSCHEDULED.has(name)));
