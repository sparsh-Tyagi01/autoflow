import asyncio
import json
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from app.agents.orchestrator.langgraph_agent import AgentRequest, Connection, events, models

router = APIRouter()


@router.post("/models")
async def list_models(request: Connection):
    try:
        return await models(request)
    except Exception:
        raise HTTPException(422, "Provider unavailable") from None


@router.post("/stream")
async def stream(request: AgentRequest):
    async def generate():
        try:
            async for item in events(request):
                yield f"data: {json.dumps(item)}\n\n"
        except Exception:
            yield 'data: {"error":true}\n\n'
    return StreamingResponse(generate(), media_type="text/event-stream")


@router.post("/run")
async def run(request: AgentRequest):
    async def collect():
        tokens = []
        usage = {}
        async for item in events(request):
            if "token" in item:
                tokens.append(item["token"])
            if item.get("done"):
                usage = item["usage"]
        return {"response": "".join(tokens), "usage": usage}
    try:
        return await asyncio.wait_for(collect(), 115)
    except Exception:
        raise HTTPException(502, "Generation failed") from None
