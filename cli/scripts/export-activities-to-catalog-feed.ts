import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import fs from 'fs';
import { DB } from '../../lib/graph-db';
import { config } from '../../lib/config';
import log from '../../lib/log';
import { parseCSV } from '../parser';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

const catalogDir = path.resolve(__dirname, '..', 'feeds', 'csv', 'catalog');

const discoverBoards = (): string[] =>
    fs.readdirSync(catalogDir, { withFileTypes: true })
        .filter(d => d.isDirectory() && d.name !== 'ignore')
        .map(d => d.name);

const FETCH_ACTIVITIES_FOR_CONTROLS = `
    MATCH (c:Control)-[:REQUIRES_ACTIVITY]->(act:Activity)
    WHERE c.id IN $controlIds
    RETURN c.id AS controlId, properties(act) AS activity
`;

type Row = Record<string, string>;

const writeCSV = (filePath: string, rows: Row[]): void => {
    if (!rows.length) return;
    const cols = Object.keys(rows[0]);
    const esc = (v: string) => (v.includes(',') || v.includes('"') || v.includes('\n') ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c] ?? '')).join(','))];
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, lines.join('\n') + '\n');
};

// One-time export, closing the gap found live in the Onboarding landscape
// view: Activity is :Catalog data (graph.md, 2026-12-19) and belongs on the
// same amortize-once-across-every-tenant rails as Control/Obligation — not
// regenerated per tenant by re-running correlation-intelligence/
// activity-resolution-intelligence (expensive LLM reasoning, and each
// tenant could diverge on the same Control's decomposition, which is
// exactly what foundation.md §1's "one master, many synced copies"
// forbids). This reads the already-decomposed Activity nodes out of
// whichever database the generation pipeline was actually run against
// (config.db.twin.database — point DB_NAME at it) and writes
// activities.csv + edges/control_activity.csv into every board whose own
// controls.csv references a Control with a REQUIRES_ACTIVITY edge. From
// here on, every tenant gets Activity for free through the same
// catalog-sync.ts replay that already carries Control/Obligation/
// Regulation — no per-tenant LLM call required. A board's two output files
// are always fully regenerated from the live graph, not appended to, so
// rerunning after a fresh correlation-intelligence pass is safe.
async function exportBoard(board: string): Promise<void> {
    const controlsPath = path.join(catalogDir, board, 'controls.csv');
    if (!fs.existsSync(controlsPath)) return;

    const { rows: controlRows, errors } = parseCSV(controlsPath);
    if (errors.length) {
        log.warn(`[export-activities] ${board}/controls.csv: ${errors.join('; ')}`);
        return;
    }
    const controlIds = controlRows.map((r) => r.id);
    if (!controlIds.length) return;

    const raw: any = await db().fetch(FETCH_ACTIVITIES_FOR_CONTROLS, { controlIds });
    const rows = Array.isArray(raw) ? raw : [raw];
    const matches = rows.filter((r: any) => r?.activity);
    if (!matches.length) {
        log.info(`[export-activities] ${board}: no Activity-linked Controls — skipping`);
        return;
    }

    // Dedup Activities by id within the board — many-Controls-to-one-Activity
    // means the same Activity can surface once per matching Control row.
    const activitiesById = new Map<string, Row>();
    const controlActivityEdges: Row[] = [];
    for (const { controlId, activity } of matches) {
        activitiesById.set(activity.id, {
            id: activity.id,
            name: activity.name ?? '',
            evidenceMethod: activity.evidenceMethod ?? '',
            evidenceDescription: activity.evidenceDescription ?? '',
            decompositionStatus: activity.decompositionStatus ?? '',
        });
        controlActivityEdges.push({ controlId, activityId: activity.id });
    }

    writeCSV(path.join(catalogDir, board, 'activities.csv'), Array.from(activitiesById.values()));
    writeCSV(path.join(catalogDir, board, 'edges', 'control_activity.csv'), controlActivityEdges);
    log.info(`[export-activities] ${board}: ${activitiesById.size} activities, ${controlActivityEdges.length} control_activity edges`);
}

async function main() {
    const boards = discoverBoards();
    log.info(`[export-activities] source db: ${config.db.twin.database} — boards: ${boards.join(', ')}`);
    for (const board of boards) {
        await exportBoard(board);
    }
    await DB.closeAll();
}

main().catch((err) => {
    log.error(`[export-activities] failed: ${err.message}`);
    process.exit(1);
});
