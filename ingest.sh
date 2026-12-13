#!/usr/bin/env bash
set -e

TS="npx ts-node --project cli/tsconfig.json"
TS_AGENTS="npx ts-node --project agents/tsconfig.json"

echo "==> [1/3] Catalog sync (all authority boards)..."
$TS cli/orchestration/catalog-sync.ts
echo "==> [2/3] Backfill Asset->Control (COVERED_BY)..."
$TS cli/scripts/backfill-asset-control.ts
# Catalog-only, run once per full sync — not per-tenant (correlation-intelligence
# reasons over the shared central catalog, not any one tenant's data). Self-guards
# against overlap with an on-demand Matrix UI trigger via its own CorrelationRun
# lock (control-matrix-plan.md §4), so running it here is always safe.
echo "==> [3/3] Correlation ingest (cross-framework control reuse)..."
$TS_AGENTS agents/index.ts correlation-intelligence
echo "==> Ingestion complete."
