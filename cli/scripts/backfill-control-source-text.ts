import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import fs from 'fs';
import { DB } from '../../lib/graph-db';
import { config } from '../../lib/config';
import log from '../../lib/log';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

// One-time backfill, activity-model-plan.md's second addendum (D10) — Control.name/
// description were paraphrased during Phase 1 ingestion, so the PDF's verbatim
// "C: ..." control text survives nowhere on the live graph, only in
// .design/reasoning-engine/sample.md. There is no stored back-reference from a
// Control to its exact (asset, framework, item#) PDF cell, so this joins
// positionally within each (SubjectType, Framework) group: sample.md's items
// (01, 02, ...) zipped against that group's Controls ordered by Obligation.id.
// Only applied where the item count matches exactly — verified live before this
// script was written that 23 of 26 groups align; the other 3 are a real
// pre-existing data issue (a Fire Act obligation tagged Framework:ISO instead of
// Framework:CPCB) or fold in pre-existing rows beyond the matrix's own items
// (Hazardous Waste Yard/CPCB) — those are skipped, not guessed.
const FRAMEWORK_COLUMNS = ['CPCB', 'ISO', 'ESG', 'AMC / Insurance'] as const;
const FRAMEWORK_TAG: Record<string, string> = {
    'CPCB': 'Framework:CPCB', 'ISO': 'Framework:ISO', 'ESG': 'Framework:ESG', 'AMC / Insurance': 'Framework:AMC-Insurance',
};

interface SourceItem { itemNo: string; obligationText: string; cadence: string; controlText: string; }
interface SourceRow { asset: string; cells: Record<string, SourceItem[]>; }

const parseCell = (cellText: string): SourceItem[] => {
    if (!cellText || cellText.trim() === '' || /^(N\/A|No .* obligation.*)$/i.test(cellText.trim())) return [];
    return cellText.split('<br>')
        .map(item => item.match(/\*\*(\d+):\*\*\s*(.+?)\s*\[([^\]]+)\]\s*C:\s*(.+)/))
        .filter((m): m is RegExpMatchArray => m !== null)
        .map(m => ({ itemNo: m[1], obligationText: m[2].trim(), cadence: m[3].trim(), controlText: m[4].trim() }));
};

// Normalizes "Lifts / Elevator" (sample.md's spaced slash) against the registry's
// "Lifts/Elevator" — the one asset label where the two sources disagree on
// whitespace; everything else already matches SubjectType.name verbatim.
const normalizeAsset = (asset: string): string => asset.replace(/\s*\/\s*/g, '/');

const parseSampleMd = (): SourceRow[] => {
    const text = fs.readFileSync(path.resolve(__dirname, '../../.design/reasoning-engine/sample.md'), 'utf-8');
    const lines = text.split('\n').filter(l => l.trim().startsWith('|') && !l.includes(':---'));
    return lines.slice(1).map(line => {
        const cols = line.split('|').map(c => c.trim()).filter((_, i, arr) => i > 0 && i < arr.length - 1);
        const asset = normalizeAsset(cols[0].replace(/\*\*/g, '').trim());
        const cells: Record<string, SourceItem[]> = {};
        FRAMEWORK_COLUMNS.forEach((fw, i) => { cells[fw] = parseCell(cols[i + 1] ?? ''); });
        return { asset, cells };
    }).filter(row => row.asset);
};

const FETCH_GROUP_CONTROLS = `
    MATCH (o:Obligation)-[:BINDS_TO_TYPE]->(st:SubjectType {name: $asset})
    WHERE any(t IN o.tags WHERE t = $tag)
    MATCH (c:Control)-[:IMPLEMENTS]->(o)
    RETURN c.id AS controlId
    ORDER BY o.id
`;

const SET_SOURCE_TEXT = `
    MATCH (c:Control {id: $controlId})
    SET c.sourceText = $sourceText
`;

async function main() {
    const sourceRows = parseSampleMd();
    let matched = 0, skipped = 0;
    for (const row of sourceRows) {
        for (const fw of FRAMEWORK_COLUMNS) {
            const items = row.cells[fw];
            if (items.length === 0) continue;
            const tag = FRAMEWORK_TAG[fw];
            const raw: any = await db().fetch(FETCH_GROUP_CONTROLS, { asset: row.asset, tag });
            const controlIds: string[] = (Array.isArray(raw) ? raw : [raw]).map((r: any) => r.controlId).filter(Boolean);
            if (controlIds.length !== items.length) {
                log.info(`backfill-control-source-text: SKIP ${row.asset} / ${fw} — source has ${items.length} item(s), graph has ${controlIds.length}`);
                skipped++;
                continue;
            }
            for (let i = 0; i < controlIds.length; i++) {
                await db().exec(SET_SOURCE_TEXT, { controlId: controlIds[i], sourceText: items[i].controlText });
                matched++;
            }
        }
    }
    log.info(`backfill-control-source-text: ${matched} Control.sourceText set, ${skipped} group(s) skipped (count mismatch)`);
    await DB.closeAll();
}

main().catch(err => {
    log.error('backfill-control-source-text: failed', err.message);
    process.exit(1);
});
