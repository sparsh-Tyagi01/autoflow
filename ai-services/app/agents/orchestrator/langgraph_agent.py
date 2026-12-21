from typing import Literal
import httpx
from langchain.agents import create_agent
from langchain_core.tools import tool
from pydantic import BaseModel, Field, SecretStr

from app.agents.tools.tool_registry import get_tools_by_name, search_tool
from app.rag.services.retrieval_service import retrieve_context

ENDPOINTS = {
    "openai": "https://api.openai.com/v1",
    "groq": "https://api.groq.com/openai/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "gemini": "https://generativelanguage.googleapis.com/v1beta",
    "anthropic": "https://api.anthropic.com/v1",
}


class Connection(BaseModel):
    provider: Literal["gemini", "openai", "anthropic", "groq", "openrouter"]
    api_key: SecretStr


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AgentRequest(Connection):
    user_id: str = Field(pattern="^[a-f0-9]{24}$")
    agent_id: str | None = None
    message: str = Field(min_length=1, max_length=64000)
    history: list[Turn] = Field(default_factory=list, max_length=20)
    system_prompt: str = "You are a helpful assistant."
    tools: list[str] = Field(default_factory=list)
    search_key: SecretStr | None = None
    rag_enabled: bool = False
    model: str
    temperature: float = Field(default=0.7, ge=0, le=2)
    max_tokens: int = Field(default=4096, ge=1, le=32768)


async def models(connection: Connection):
    provider = connection.provider
    key = connection.api_key.get_secret_value()
    headers = {"Authorization": f"Bearer {key}"}
    if provider == "gemini":
        headers = {"x-goog-api-key": key}
    elif provider == "anthropic":
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
    async with httpx.AsyncClient(timeout=10) as client:
        if provider == "openrouter":
            (await client.get(ENDPOINTS[provider] + "/key", headers=headers)).raise_for_status()
        response = await client.get(ENDPOINTS[provider] + "/models", headers=headers)
        response.raise_for_status()
        data = response.json()
    if provider == "gemini":
        return [item["name"].removeprefix("models/") for item in data["models"]
                if "generateContent" in item.get("supportedGenerationMethods", [])]
    return [item["id"] for item in data["data"]]


def build_model(request: AgentRequest):
    params = dict(model=request.model, api_key=request.api_key.get_secret_value(),
                  temperature=request.temperature, max_tokens=request.max_tokens, max_retries=1)
    if request.provider == "gemini":
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(**params)
    if request.provider == "anthropic":
        from langchain_anthropic import ChatAnthropic
        return ChatAnthropic(**params)
    from langchain_openai import ChatOpenAI
    return ChatOpenAI(base_url=ENDPOINTS[request.provider], stream_usage=True, **params)


async def events(request: AgentRequest):
    @tool
    def rag_search(query: str) -> str:
        """Search authorized knowledge documents and cite their sources."""
        return retrieve_context(query, request.user_id, request.agent_id)

    tools = get_tools_by_name(request.tools)
    if "web_search" in request.tools and request.search_key:
        tools.append(search_tool(request.search_key.get_secret_value()))
    if request.rag_enabled:
        tools.append(rag_search)
    agent = create_agent(build_model(request), tools, system_prompt=request.system_prompt)
    messages = [turn.model_dump() for turn in request.history]
    messages.append({"role": "user", "content": request.message})
    usage = {"input": 0, "output": 0, "total": 0}
    async for chunk, metadata in agent.astream(
        {"messages": messages}, config={"recursion_limit": 12}, stream_mode="messages"
    ):
        if metadata.get("langgraph_node") != "model":
            continue
        if chunk.text:
            yield {"token": str(chunk.text)}
        if chunk.usage_metadata:
            for name in usage:
                usage[name] += chunk.usage_metadata.get(name + "_tokens", 0)
    yield {"done": True, "usage": usage}
