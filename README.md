# AutoFlow

AutoFlow runs a Next.js dashboard, an Express gateway with BullMQ workers, and a private FastAPI agent service. MongoDB stores accounts, encrypted connections, messages, uploads and workflows. Redis backs jobs, rate limits and session revocation.

## Local setup

Use Node 22+, Python 3.10, MongoDB and Redis. Install dependencies with `npm ci` in both `frontend` and `backend`. From the project root run `python3.10 -m venv .venv` and `.venv/bin/python -m pip install -r ai-services/requirements.txt`.

### One-command local workspace

With dependencies installed and redis-server on your PATH, run the following from the repository root.

```sh
.venv/bin/python run_local.py
```

The launcher builds the gateway and starts MongoDB, Redis, FastAPI, Express and Next.js on loopback. It downloads a MongoDB binary on first use. Keep ports 27027, 6389, 8000, 8080 and 3000 free. Open http://localhost:3000/register and use Ctrl+C to stop. Your local accounts, documents, database files and encryption keys persist under `.local/`. Keep this directory private and back it up together. This workspace is independent of the manual setup below.

To try a run without any API credentials, create a workflow, remove the default AI step, add Format text and Approval, save, activate, run and approve. For AI features, connect your own key in Settings → Model providers. Review the last 20 saved agent configurations in the agent editor and save a previous configuration as a new version. Settings → Profile controls in-app updates for this browser.

### Manual setup

Generate three independent values with `openssl rand -hex 32`. Replace the placeholders below. Keep the credential encryption key stable and back it up securely. Losing it requires reconnecting every provider.

In `backend/.env` set

```dotenv
PORT=8080
CLIENT_URL=http://localhost:3000
MONGO_URI=mongodb://127.0.0.1:27017/autoflow
REDIS_URL=redis://127.0.0.1:6379
AI_SERVICE_URL=http://127.0.0.1:8000
JWT_SECRET=<random session signing secret>
CREDENTIAL_KEY=<64 hex characters>
AI_SERVICE_SECRET=<random internal service secret>
```

In `ai-services/.env` set `AI_SERVICE_SECRET` to the same internal secret. Use one Uvicorn process with embedded Qdrant. Its local data directory defaults to `ai-services/qdrant_data` when launched from the AI service directory. The first indexing operation downloads the BGE Small EN v1.5 embedding model.

In `frontend/.env.local` set

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8080/api
NEXT_PUBLIC_SOCKET_URL=http://localhost:8080
```

Start MongoDB and Redis, then run each service in its own terminal.

| Directory | Command |
| --- | --- |
| ai-services | `../.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000` |
| backend | `npm run dev` |
| frontend | `npm run dev` |

Open http://localhost:3000 and register. In Settings → Model providers, test a key and select a chat-capable model. The newest model connection powers default chat and new workflow tasks. Each provider has one saved key per user. Connect Tavily separately for web search. Provider usage counts toward the connected account. Model discovery verifies access to the list, and individual models may have additional capability or access limits.

## Existing data

Use Knowledge → Re-index for previously uploaded documents. This rebuilds the local index from the file kept by the gateway. Missing files require a new upload. Legacy Pinecone vectors and previous service-side copies are outside the local deletion flow. Agents with older model IDs may need a new model selection. Use the agent editor to enable tools individually. Optional specialist delegation invokes research, knowledge or code specialists using the selected connection and a subset of the parent agent's tools. Enabling delegation can consume additional provider quota. Memory-enabled chat persists LangGraph state in `agent-checkpoints.sqlite` under the AI service working directory. Override its path with `CHECKPOINT_PATH`. Treat the SQLite file and Qdrant directory as private user data.

## Workflows

Build a workflow by selecting a step and adding the next task. Drag between ports to reconnect nodes. The first condition output is the yes branch, the second is no. Both must be connected. Format text uses `{{input}}` for the preceding result. Save and activate the workflow before running it. Schedule times use UTC.

History shows the latest 25 runs. Select one to review outputs, approve or cancel a pending action, or retry a failed step against the original graph snapshot. Cancellation stops subsequent steps. An external request already in progress may finish.

- HTTP delivery requires a server-defined exact HTTPS destination. Set `WORKFLOW_ENDPOINTS` to a JSON object mapping names to trusted URLs. The receiver should deduplicate requests using the supplied `Idempotency-Key`.
- Email delivery uses the owner's Resend connection and a verified sender. Both delivery types require an approval step directly before them.
- For incoming webhooks, choose the webhook trigger, save, activate and rotate the token. Send a POST to `/api/workflows/<id>/webhook` with an Authorization bearer token, a unique UUID in `Idempotency-Key`, and JSON containing a string field named `input`. Reuse that UUID on retries.

## Checks

Run `npm test` and `npm run test:integration` in backend. Integration tests require a local redis-server executable and download a temporary MongoDB binary on first use. Run `npm run lint`, `npm run build` and `../.venv/bin/python workflow_browser.py` in frontend. The browser smoke test uses installed Chrome and a fixture API on desktop and mobile layouts. Run `../.venv/bin/python -m unittest test_runtime` in ai-services. AI tests use synthetic documents, in-memory Qdrant and a mock chat model.
