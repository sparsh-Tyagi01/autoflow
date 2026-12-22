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


@router.delete("/memory/{user_id}/{conversation_id}")
async def erase_memory(user_id: str, conversation_id: str):
    import os
    import re
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

    if not all(re.fullmatch("[a-f0-9]{24}", value) for value in (user_id, conversation_id)):
        raise HTTPException(400, "Invalid identifier")
    path = os.getenv("CHECKPOINT_PATH", "agent-checkpoints.sqlite")
    async with AsyncSqliteSaver.from_conn_string(path) as saver:
        await saver.setup()
        async with saver.conn.execute(
            "SELECT DISTINCT thread_id FROM checkpoints WHERE thread_id LIKE ?",
            (f"{user_id}/{conversation_id}/%",)
        ) as cursor:
            threads = await cursor.fetchall()
        for (thread,) in threads:
            await saver.adelete_thread(thread)
    return {"deleted": True}
