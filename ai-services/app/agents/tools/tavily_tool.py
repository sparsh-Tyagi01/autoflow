from typing import Optional

from tavily import AsyncTavilyClient


async def tavily_search_tool(
    query: str,
    api_key: str = "",
    search_depth: str = "advanced",
    max_results: int = 5,
    include_answer: bool = True,
    include_raw_content: bool = False,
    topic: Optional[str] = "general",
) -> dict:
    """
    Perform a real-time web search using the Tavily API.

    Args:
        query: The search query string.
        search_depth: "basic" (faster) or "advanced" (more thorough).
        max_results: Number of search results to return (max 10).
        include_answer: Whether to include a direct AI-generated answer.
        include_raw_content: Whether to include full page content.
        topic: "general" or "news" for news-focused searches.

    Returns:
        A dict with keys: answer, results (list of url/title/content),
        query, and response_time.
    """


    if not api_key:
        return {
            "error": "TAVILY_API_KEY is not set.",
            "answer": None,
            "results": [],
            "query": query,
        }

    client = AsyncTavilyClient(api_key=api_key)

    response = await client.search(
        query=query,
        search_depth=search_depth,
        max_results=max_results,
        include_answer=include_answer,
        include_raw_content=include_raw_content,
        topic=topic,
    )

    # Normalise the response into a clean dict
    results = [
        {
            "title": r.get("title", ""),
            "url": r.get("url", ""),
            "content": r.get("content", ""),
            "score": r.get("score", 0.0),
        }
        for r in response.get("results", [])
    ]

    return {
        "query": query,
        "answer": response.get("answer"),
        "results": results,
        "response_time": response.get("response_time"),
    }
