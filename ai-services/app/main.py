import os
from secrets import compare_digest

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException

load_dotenv()
# All model calls use credentials supplied by the authenticated gateway.
for variable in ("GOOGLE_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY",
                 "GROQ_API_KEY", "OPENROUTER_API_KEY", "TAVILY_API_KEY"):
    os.environ.pop(variable, None)
# Provider inputs and private documents stay out of external traces.
for variable in ("LANGCHAIN_TRACING_V2", "LANGCHAIN_TRACING", "LANGSMITH_TRACING"):
    os.environ[variable] = "false"

from app.routes.agent_route import router as agents
from app.routes.rag_route import router as rag


def authorize(authorization: str = Header(default="")):
    secret = os.getenv("AI_SERVICE_SECRET", "")
    if len(secret) < 32 or not compare_digest(authorization.encode(), f"Bearer {secret}".encode()):
        raise HTTPException(401, "Unauthorized")


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(agents, prefix="/agents", dependencies=[Depends(authorize)])
app.include_router(rag, prefix="/rag", dependencies=[Depends(authorize)])


@app.get("/health")
def health_public():
    return {"status": "ok"}


@app.get("/", dependencies=[Depends(authorize)])
def health():
    return {"status": "ok"}
