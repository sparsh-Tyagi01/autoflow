# AutoFlow

AutoFlow runs a Next.js dashboard, an Express gateway with BullMQ workers, and a private FastAPI agent service. MongoDB stores accounts, encrypted connections, messages, uploads and workflows. Redis backs jobs, rate limits and session revocation.

## Local setup

Use Node 22+, Python 3.10, MongoDB and Redis. Install dependencies with `npm ci` in both `frontend` and `backend`. From the project root run `python3.10 -m venv .venv` and `.venv/bin/python -m pip install -r ai-services/requirements.txt`.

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

Use Knowledge → Re-index for previously uploaded documents. This rebuilds the local index from the file kept by the gateway. Missing files require a new upload. Legacy Pinecone vectors and previous service-side copies are outside the local deletion flow. Agents with older model IDs may need a new model selection. Only the calculator, public GitHub metadata, authorized document retrieval and optional Tavily search are currently enabled.

Workflows support linear AI and delay steps with manual or scheduled execution. The dashboard creates a single AI task. Activate it before using Run now. Refresh to view the latest result. HTTP and graph workflows require further implementation.

## Checks

Run `npm test` and `npm run build` in backend, `npm run lint` and `npm run build` in frontend, and `../.venv/bin/python -m unittest test_runtime` in ai-services. The AI tests use synthetic documents, in-memory Qdrant and a mock chat model.
