#!/usr/bin/env bash
set -e

TS="npx ts-node --project cli/tsconfig.json"
TS_AGENTS="npx ts-node --project agents/tsconfig.json"

echo "==> [1/3] Catalog sync (all authority boards)..."
$TS cli/orchestration/catalog-sync.ts
echo "==> [2/3] Backfill Asset->Control (COVERED_BY)..."
$TS cli/scripts/backfill-asset-control.ts
# Catalog-only, run once per full sync — not per-tenant (correlation-intelligence
# reasons over the shared central catalog, not any one tenant's data). --wait makes
# this block on an existing run (e.g. a Matrix UI Correlate click) rather than skip
# outright — a sync's freshly-ingested rows must get a correlation pass, not silently
# miss one because the shared CorrelationRun lock (control-matrix-plan.md §4/§4b)
# happened to be held by something else at this exact moment.
echo "==> [3/3] Correlation ingest (cross-framework control reuse) — started $(date '+%H:%M:%S')..."
$TS_AGENTS agents/index.ts correlation-intelligence --wait
echo "==> [3/3] Correlation ingest complete — $(date '+%H:%M:%S')."
echo "==> Ingestion complete."
