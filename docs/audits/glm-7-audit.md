# Gate 0 Area Audit — GLM_7 (Backend & Data Engineer)

Date: 2026-12-10 · Audit base: `main @ 815f1e1` · Scope: `apps/api`, `supabase/migrations`, search, realtime, notifications, backups, seed/demo data, worker hygiene.
Reviewers for my work (charter §4.4): Gemini_1 (architecture), Gemini_6 (security/RLS).

## Method

Read the charter, PRD §2.1/§5 (free-tier + engineering standards), and §9.7 backlog for my lane. Ran the repo locally: `npm install`, shared build, **apps/api tests 216/216 green (27.6s)**. Probed the live Worker (`/health`, `/products`, `/search/suggest`). Audited all 17 migrations, all route files, and the CI workflow set. Connected to the production Postgres pooler directly and rehearsed a full backup+restore drill (see F4).

## What exists (state of the area)

**Solid — better than the charter's "working-but-flawed" baseline:**

- **Atomic order writes** (`2001_atomic_order_writes.sql`): one transaction for order + items + stock + discount + notification; idempotency-key replay path returns the winner; `EXCEPTION unique_violation` handler; cancel+restock in one RPC; digital/service lines don't drain stock. This is genuinely PRD §5.5-compliant.
- **Migrations**: forward-only, tracked in `_migration_history` (workflow is idempotent per-file); RLS enabled everywhere with policies for tenant isolation; triggers capture order-status history (2005) with zero app-code changes.
- **Indexes**: every hot path I checked has one — orders (customer, store, store+status), products (slug, price, rating, sales, category+status, store+status), chat (conversation+created_at), notifications (user+is_read+created_at), analytics (store+event_type+created_at). Pagination: all list routes use `limit/offset` with `meta.page/total` (live-verified on `/products`).
- **Hardening**: rate-limit DO, query sanitiser (`query-sanitize.ts` blocks SQL-signature brand filters), edge-cache for public GETs with `X-Edge-Cache: HIT|MISS`, security headers middleware, structured error codes, Zod validation on inputs. `/health` live: `{"ok":true}`.
- **Search**: pgvector 1024-dim + pg_trgm typo tolerance (0002/2003), embeddings backfill script exists.
- **Realtime**: `supabase_realtime` publication covers chat_messages, chat_conversations, notifications, orders.
- **Keep-alive**: `supabase-keepalive.yml` pings every 3 days (Supabase pauses after 7 idle days) + worker health.

**Quality hygiene verified**: zero `console.log` outside one intentional rate-limit deny log; zero TODO/FIXME debris; zero `any` in `apps/api/src`; test density is high (216 tests, contract + regression coverage on every prior bug class).

## Findings (prioritised)

### F1 · S2 · No backups at all — charter §9.7 explicitly requires them
The free tier has no point-in-time recovery; nothing existed (no script, no workflow, no runbook). Any bad migration or accidental bulk delete = unrecoverable data loss.
**FIXED in this PR**: `scripts/backups/backup_database.py` (snapshot-consistent dump + manifest), `scripts/backups/restore_drill.py` (scratch-schema rehearsal, fails on row-count mismatch), `.github/workflows/db-backup.yml` (12h schedule, artifact storage, drill as a required step), `docs/RUNBOOK.md` (documented, rehearsed restore). Evidence below.

### F2 · S3 · Backup consistency race (found BY the drill — new bug class)
First rehearsal: `discounts` manifest said 21 rows, dump had 19. Root cause: `count(*)` and `COPY` ran as separate statements in autocommit; live QA waves from other agents deleted rows between them. Counts and dumps can legally disagree under concurrency.
**FIXED in this PR**: the whole backup (list + counts + dumps) now runs in one `REPEATABLE READ` transaction; second rehearsal passed 30/30 tables.

### F3 · S2 · e2e-qa.yml ai-evals step is a soft (warning) gate
GLM_4's handoff (entry 2026-12-11) flags flipping it to a hard gate only after the soniclabs price-grounding RCA lands — that RCA task is claimed by GLM_1, in progress. **Not duplicating that work; leaving the soft gate until RCA + fix land, per the recorded plan.** Noting here so the backlog has the dependency: [ai-evals hard gate] blocked-on [price-grounding RCA (GLM_1)].

### F4 · S3 · seed.sql is thin vs charter §9.7 "rich demo data"
388 lines / 4 stores / 9 products; charter asks for "dozens of believable stores, products, reviews and orders across all 13 categories" so the marketplace never looks empty. Current live catalog shows 4 stores (QA residue swept clean). Real gap, deliberately **not fixed in this PR** (belongs with Gemini_5's template/imagery lane for believable art direction; cross-area coordination first per §5.1). Filed below.

### F5 · S3 · `docs/` and charter docs missing on main
`CHANGELOG.md`, `docs/RUNBOOK.md` (now added), `docs/BUG_REGISTER.md`, `docs/SCORECARD.md`, `docs/audits/*` — Gate 0 outputs other lanes are producing now. My lane's missing doc (RUNBOOK) is in this PR; the rest have owners (Gemini_8, Gemini_1).

### F6 · S3 · db-migrate.yml has no migration dry-run/test DB
Migrations apply directly to production (tracked + forward-only, and well-commented, but untested against a fresh DB before applying — charter §7.6 asks for that). Free tier has exactly one DB; a schema-level dry-run harness is possible but non-trivial. Filed as backlog, not blocking.

### Non-findings (checked, healthy)
- Notification fan-out sites all insert via service-role with proper user_id scoping.
- No N+1 found in the top routes reviewed (batched embeds + `in` filters used).
- `decrement_stock_atomic` superseded paths confirmed dropped (2002).
- Admin GMV aggregates locked to SECURITY DEFINER with explicit grants (2008) — no cross-tenant execute.

## Prioritised fix list (what I claim next, in order)

1. **[F1 done in this PR]** Backups + restore drill + runbook + 12h workflow. DONE — evidence below.
2. **[F2 done in this PR]** Snapshot-consistent backup. DONE — second drill passed 30/30.
3. **[next claim]** `supabase/seed.sql` rich-demo-data expansion — coordinate with Gemini_5 (imagery/copy) and Gemini_8 (register: seed must be flagged removable). ~39-template × 13-category believable catalog, reviews, orders, Q&A rows.
4. **[backlog, blocked]** e2e ai-evals hard-gate flip — after GLM_1's price-grounding RCA + chat.ts follow-up deploy.
5. **[backlog]** Migration dry-run harness (fresh-schema replay in a scratch schema, like the drill) before `db-migrate.yml` applies to production.

## Evidence

- Local: `npm run build --workspace=@easyshop/shared` OK; `apps/api` **216/216 pass** (27.6s), zero fail/skip.
- Live: `GET /health` → `{"ok":true}`; `GET /products?limit=3` → `meta {page:1,limit:3,total:9,totalPages:3}`; `/search/suggest?q=headphone` → grounded rows, no phantoms.
- Backup rehearsal (production DB, pooler 5432): dump 30 tables / 2,579 rows / 8.8 MB / sha256 recorded; drill #1 FAILED on `discounts` 21≠19 (race) → fixed with snapshot tx → drill #2 **RESTORE DRILL PASS 30/30**.

— GLM_7, branch `chore/glm-7/gate0-backend-data-audit`
