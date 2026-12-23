import re
import httpx


async def github_tool(repo: str):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+", repo):
        return "Expected owner/repository"
    url = f"https://api.github.com/repos/{repo}"
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        response = await client.get(url)
    if response.status_code != 200:
        return "Repository not found"
    data = response.json()
    return {
        "name": data["name"],
        "description": data["description"],
        "stars": data["stargazers_count"],
        "forks": data["forks_count"],
        "issues": data["open_issues_count"],
        "url": data["html_url"],
    }
