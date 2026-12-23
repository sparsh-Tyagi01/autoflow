# AutoFlow TODO

Remaining polish, testing, and production-readiness tasks.

## Testing & Verification
- [ ] Run backend integration test suite (`cd backend && npm run test:integration`) with Redis and MongoDB binary.
- [ ] Update and run Playwright smoke tests (`cd frontend && ../.venv/bin/python workflow_browser.py`) against the rebuilt workflow editor.
- [ ] Expand Playwright smoke tests to cover chat, agents, knowledge, analytics, and settings.
- [ ] Add AI service tests for `delegate` specialist limits, `web_search` formatting/error handling, and DOCX zip-bomb protection.

## Features & UX
- [ ] Add per-model pricing table so `analytics.cost` reflects real estimated spend instead of `$0.00`.
- [ ] Support custom cron expressions in the workflow trigger selector (currently 3 fixed UTC presets).
- [ ] Add an optional agent selector to workflow `Knowledge search` steps to pass `agent_id` to `POST /rag/search`.
- [ ] Add active-theme toggle to the mobile workspace navigation bar (`frontend/app/(dashboard)/layout.tsx`).
- [ ] Add `htmlFor`/`id` label associations on remaining Login, Register, and Agent form inputs.
- [ ] Add Escape / click-outside closing for the Agent picker dropdown in `chat-window.tsx`.
- [ ] Load Geist Mono font in `frontend/app/layout.tsx` (or update `--font-mono` in `globals.css`).
- [ ] Add `remark-gfm` to `MessageBubble` for styled markdown tables, checklists, and strikethrough.

## Backend & Reliability
- [ ] Replace in-worker `setTimeout` for workflow `delay` steps (`backend/src/services/runs.ts`) with BullMQ delayed jobs.
- [ ] Support aborting in-flight `ai`/`api`/`email` requests when a workflow run is cancelled.
- [ ] Support `username`, `rediss://` TLS, and DB index in `getRedisConnectionOptions` (`backend/src/services/queue.service.ts`).
- [ ] Migrate deprecated BullMQ `getRepeatableJobs()` / `removeRepeatableByKey()` calls when upgrading BullMQ.
- [ ] Return `400`/`404` instead of `500` on invalid MongoDB ObjectIds across `agent.controller.ts` and `workflow.controller.ts`.
- [ ] Coordinate `DELETE /agents/memory/{user_id}/{conversation_id}` with `_locks` in `ai-services`.
- [ ] Add structured logging (without secrets or PII) for caught exceptions in `agent_route.py` and `rag_route.py`.
- [ ] Make `deleteUpload` transition atomically to prevent race conditions with concurrent `reindex`.
- [ ] Parse `WORKFLOW_ENDPOINTS` once at startup instead of on every `api` step.
- [ ] Add constant-time dummy bcrypt check on login when no user exists.

## Dependency & Schema Cleanup
- [ ] Remove unused backend dependencies and sync lockfile: `stripe`, `bcrypt` (uses `bcryptjs`); move `@types/multer` to `devDependencies`; add `ts-node` to `devDependencies`.
- [ ] Remove unused frontend dependencies and sync lockfile: `@tanstack/react-query`, `react-dropzone`, `next-themes`; move `shadcn` to `devDependencies`.
- [ ] Remove or wire unused Mongoose schema fields: `agent.model.ts` (`knowledgeBases`, `status`, `avatar`), `message.model.ts` (`tool` role), `conversation.model.ts` (`threadId`), `upload.model.ts` (`indexVersion`, `metadata`).

## Production & Scaling
- [ ] Configure `trust proxy` in `backend/src/app.ts` when deploying behind a reverse proxy so IP rate limiting works per client.
- [ ] Switch embedded Qdrant (`QDRANT_PATH`, single-process only) to a Qdrant server (`QDRANT_URL`) for multi-worker/replica scaling.
- [ ] Pre-download `BAAI/bge-small-en-v1.5` in `ai-services/Dockerfile` if deploying in offline/firewalled environments.
