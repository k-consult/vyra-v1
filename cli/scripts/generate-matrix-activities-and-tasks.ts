import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { DB } from '../../lib/graph-db';
import { config } from '../../lib/config';
import log from '../../lib/log';

const db = () => DB.get(config.db.twin.database, {
    uri: config.db.twin.uri,
    user: config.db.twin.user,
    password: config.db.twin.password,
});

// One-time backfill, activity-model-plan.md's addendum (D7/D8) — closes two gaps
// found live after D1-D6 shipped:
//   D7: every Control that feeds the obligation-control-matrix gets its own 1:1
//       Activity at ingestion time, not just the ones correlation-intelligence
//       happens to match. ACT-<id> mirrors agents/agents/correlation-intelligence's
//       own activityIdFor() naming — duplicated, not imported, same cross-workspace
//       convention this file's MATRIX_ROWS query comment already documents.
//   D8: Task/Schedule generation for the matrix boards (cpcb/iso/esg/amc-insurance/
//       fire), which D4 deferred INSTANCE_OF on for lack of exactly this. Reuses the
//       Obligation.frequencyUnit/frequencyInterval already seeded with the matrix
//       data (control-matrix-plan.md §2) rather than inventing new source data.
//       Mirrors the original 09_Task_Master precedent exactly: Fixed-cadence
//       Obligations (frequencyUnit populated) get a Task + Schedule and start
//       'open'; event-cadence ones (blank frequencyUnit, e.g. HW-02/HW-05's
//       "per disposal") get a Task only, no Schedule, and start 'closed' (dormant).
// Idempotent (MERGE) — safe to rerun after any catalog-sync.
const BACKFILL_ACTIVITIES = `
    MATCH (c:Control)-[:IMPLEMENTS]->(o:Obligation)
    WHERE any(t IN o.tags WHERE t STARTS WITH 'Framework:') AND NOT (c)-[:REQUIRES_ACTIVITY]->(:Activity)
    MERGE (act:Activity {id: 'ACT-' + replace(c.id, 'CTRL-', '')})
    ON CREATE SET act.name = c.name, act.createdAt = datetime()
    MERGE (c)-[:REQUIRES_ACTIVITY]->(act)
    RETURN count(DISTINCT act) AS activitiesCreated
`;

const BACKFILL_TASKS_AND_SCHEDULES = `
    MATCH (c:Control)-[:IMPLEMENTS]->(o:Obligation)
    WHERE any(t IN o.tags WHERE t STARTS WITH 'Framework:') AND NOT (c)<-[:IMPLEMENTS]-(:Task)
    WITH c, o, ('TSK-' + replace(c.id, 'CTRL-', '')) AS taskId, o.frequencyUnit IS NOT NULL AS isFixed
    MERGE (t:Task:Catalog {id: taskId})
    ON CREATE SET t.name = o.name, t.controlId = c.id,
        t.status = CASE WHEN isFixed THEN 'open' ELSE 'closed' END,
        t.createdAt = datetime()
    MERGE (t)-[:IMPLEMENTS]->(c)
    WITH t, o, isFixed
    FOREACH (_ IN CASE WHEN isFixed THEN [1] ELSE [] END |
        MERGE (s:Schedule:Catalog {id: 'SCH-' + t.id})
        ON CREATE SET s.name = 'Schedule - ' + t.id, s.cadenceUnit = o.frequencyUnit,
            s.cadenceInterval = o.frequencyInterval, s.anchorDate = '2026-01-01', s.taskId = t.id
        MERGE (s)-[:APPLIES_TO]->(t)
    )
    RETURN count(DISTINCT t) AS tasksCreated
`;

// Separate from BACKFILL_TASKS_AND_SCHEDULES on purpose: 5 of the matrix's Controls
// are reused CPCB rows that already had a Task from the original 09_Task_Master
// pipeline (control-matrix-plan.md's D5 "reuse existing rows," not a duplicate) —
// the query above correctly skips creating a second Task for them, but that also
// means it never gives their existing Task an INSTANCE_OF edge. This step links
// every Task (old or newly created above) to its Control's Activity uniformly,
// independent of which path created the Task.
const LINK_TASKS_TO_ACTIVITIES = `
    MATCH (t:Task)-[:IMPLEMENTS]->(c:Control)-[:REQUIRES_ACTIVITY]->(act:Activity)
    MERGE (t)-[:INSTANCE_OF]->(act)
    RETURN count(DISTINCT t) AS tasksLinked
`;

async function main() {
    log.info('generate-matrix-activities-and-tasks: backfilling Activity (D7)...');
    const actRaw: any = await db().exec(BACKFILL_ACTIVITIES, {});
    const actRow = Array.isArray(actRaw) ? actRaw[0] : actRaw;
    log.info(`generate-matrix-activities-and-tasks: +${actRow?.activitiesCreated ?? 0} Activity nodes`);

    log.info('generate-matrix-activities-and-tasks: backfilling Task/Schedule (D8)...');
    const taskRaw: any = await db().exec(BACKFILL_TASKS_AND_SCHEDULES, {});
    const taskRow = Array.isArray(taskRaw) ? taskRaw[0] : taskRaw;
    log.info(`generate-matrix-activities-and-tasks: +${taskRow?.tasksCreated ?? 0} Task nodes (+ Schedule where Fixed-cadence)`);

    log.info('generate-matrix-activities-and-tasks: linking Task -> Activity (D8, incl. pre-existing Tasks)...');
    const linkRaw: any = await db().exec(LINK_TASKS_TO_ACTIVITIES, {});
    const linkRow = Array.isArray(linkRaw) ? linkRaw[0] : linkRaw;
    log.info(`generate-matrix-activities-and-tasks: ${linkRow?.tasksLinked ?? 0} Task(s) now INSTANCE_OF an Activity`);

    await DB.closeAll();
}

main().catch(err => {
    log.error('generate-matrix-activities-and-tasks: failed', err.message);
    process.exit(1);
});
