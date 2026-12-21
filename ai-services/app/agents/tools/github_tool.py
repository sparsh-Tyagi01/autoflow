import re
import requests

def github_tool(
    repo: str
):

    url = (
        f"https://api.github.com/repos/{repo}"
    )

    if not re.fullmatch(r"[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+", repo):
        return "Expected owner/repository"
    response = requests.get(url, timeout=10, allow_redirects=False)

    if response.status_code != 200:
        return "Repository not found"

    data = response.json()

    return {
        "name": data["name"],
        "description":
        data["description"],
        "stars":
        data["stargazers_count"],
        "forks":
        data["forks_count"],
        "issues":
        data["open_issues_count"],
        "url":
        data["html_url"]
    }