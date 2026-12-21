from langchain_core.tools import tool

from app.agents.tools.calculator_tool import calculator_tool
from app.agents.tools.github_tool import github_tool
from app.agents.tools.tavily_tool import tavily_search_tool

@tool
def github(repo: str):
    """
    Analyze GitHub repositories
    """

    return github_tool(repo)

@tool
def calculator(expression: str):
    """
    Solve mathematical expressions
    """

    return calculator_tool(expression)

def search_tool(key: str):
    @tool
    async def web_search(query: str) -> str:
        """Search the public web. Cite the returned source URLs."""
        result = await tavily_search_tool(query=query, api_key=key)
        return "\n".join(f"{row['title']} {row['url']} {row['content'][:1500]}"
                         for row in result["results"]) or "No results"

    return web_search


TOOL_MAP = {"github": github, "calculator": calculator}


def get_tools_by_name(names):
    return [TOOL_MAP[name] for name in names if name in TOOL_MAP]
