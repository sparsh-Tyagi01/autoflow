import os

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import HumanMessage

from app.agents.tools.tavily_tool import tavily_search_tool


async def research_agent(state: dict) -> dict:
    """
    Research agent: performs real-time web search via Tavily,
    then uses the LLM to synthesise a structured, citable report
    from the live search results.
    """

    user_input: str = state["user_input"]

    # ── Step 1: Live web search ──────────────────────────────────────────────
    search_data = await tavily_search_tool(
        query=user_input,
        search_depth="advanced",
        max_results=6,
        include_answer=True,
        topic="general",
    )

    # Build a readable context block from search results
    context_lines = []

    if search_data.get("answer"):
        context_lines.append(
            f"DIRECT ANSWER FROM SEARCH:\n{search_data['answer']}\n"
        )

    for i, result in enumerate(search_data.get("results", []), 1):
        context_lines.append(
            f"[Source {i}] {result['title']}\n"
            f"  URL: {result['url']}\n"
            f"  Excerpt: {result['content']}\n"
        )

    search_context = (
        "\n".join(context_lines)
        if context_lines
        else "No live search results were returned."
    )

    # ── Step 2: LLM synthesis ────────────────────────────────────────────────
    llm = ChatGoogleGenerativeAI(
        model="gemini-2.5-flash-lite",
        google_api_key=os.getenv("GOOGLE_API_KEY"),
        temperature=0.2,
    )

    prompt = f"""You are an expert research analyst. Using ONLY the real-time
search results provided below, write a comprehensive, well-structured research
report that answers the user's request.

Rules:
- Ground every claim in the provided search results.
- Cite sources by referencing their URL inline, e.g. (Source: https://...).
- Do NOT invent facts not present in the search results.
- If the search results are insufficient, clearly state what is missing.
- Structure your response with: Summary, Key Findings, and Sources.

USER REQUEST:
{user_input}

LIVE SEARCH RESULTS:
{search_context}

Write a thorough, factual research report now."""

    response = await llm.ainvoke([HumanMessage(content=prompt)])

    state["research"] = response.content

    # Expose sources so downstream agents / the UI can display them
    state["research_sources"] = [
        {"title": r["title"], "url": r["url"]}
        for r in search_data.get("results", [])
    ]

    return state
