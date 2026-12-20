# Vyra on AWS — High-Level Approach

Today Vyra runs as a single-machine dev setup: Neo4j Desktop, local Ollama, `api`/`ui` on fixed ports, and `cli`/`agents` triggered by shell scripts or spawned as local child processes. The items below are what actually needs to change to run this in AWS — not a lift-and-shift, since a few of today's design choices (local Ollama, local-disk uploads, local process spawning) were made assuming one machine.

## 1. Containerize each workspace

`api/` (4001), `ui/` (3002), and `cli/`/`agents/` as run-to-completion jobs — each gets a Dockerfile (per `CLAUDE.md`'s "lean final prebuilt image" guidance), pushed to ECR.

## 2. Pick a Neo4j strategy — the biggest decision

Today's per-tenant-database model (`grc-tenant-<name>`) is running on Neo4j Community, which doesn't actually support multiple databases the way the code assumes (`tenants/repo.ts` already carries a Community-Edition caveat on drop). In AWS this has to resolve to one of: Neo4j Aura (managed, simplest, but it's Neo4j's cloud, not AWS-native), self-managed Enterprise on EC2/EKS with EBS, or re-architecting tenancy. Not a lift-and-shift — pick deliberately given `foundation.md`'s isolation guarantee.

## 3. Decide what happens to local Ollama

The architecture's explicit selling point is "no API key, no cloud billing" — that only holds if Ollama keeps running somewhere you control. In AWS that means a GPU EC2 instance (e.g. g5/g6) hosting it, not swapping to Bedrock/a hosted API, unless deliberately abandoning that guarantee.

## 4. Move file storage off local disk

Uploaded CSVs/documents currently land under `cli/feeds/csv/tenants/<name>/...` on the container's own filesystem (`TENANT_FEEDS_ROOT` in `api/modules/tenants/repo.ts`) — doesn't survive a restart or scale-out. Needs S3 (or EFS if the ingestion code needs a real filesystem path), with every upload/read path repointed.

## 5. Replace local child-process spawning with a real job mechanism

`api/` currently spawns `cli/`/`agents/` scripts as `ts-node` child processes on the same box (`runScript`). In AWS that becomes either an ECS task launched per run, or a queue (SQS) + worker — can't assume the API and the job share a filesystem/process space anymore.

## 6. Secrets and config

`lib/config` is already env-var driven (good) — swap the local `.env` for Secrets Manager/Parameter Store, inject via ECS task definitions.

## 7. Networking

VPC with Neo4j and Ollama in private subnets (never public), ALB in front of `api`/`ui`, security groups scoped tightly — this is a compliance product, so the network boundary itself is part of the product's credibility.

## 8. Logging/observability

`lib/log` writes to local files in production mode (winston file transports) — redirect to stdout/CloudWatch Logs instead, since container filesystems are ephemeral.

## 9. CI/CD + backup/DR

Build → ECR → ECS deploy pipeline; Neo4j backups to S3 on a schedule — matters more here than most apps, since `foundation.md`'s "nothing is deleted, only superseded" promise is only as real as the backup story behind it.
