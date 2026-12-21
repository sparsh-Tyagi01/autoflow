"""Exercise the built dashboard with a local, isolated API fixture."""
import json
import os
import subprocess
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect

ORIGIN = "http://127.0.0.1:34329"


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(7000)
    saved = []
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def fixture(route):
        request = route.request
        headers = {"Access-Control-Allow-Origin": ORIGIN,
                   "Access-Control-Allow-Credentials": "true",
                   "Access-Control-Allow-Headers": "content-type"}
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers=headers)
            return
        if request.url.endswith("/auth/me"):
            data = {"user": {"name": "Test", "email": "test@example.org"}}
        else:
            if request.method == "POST":
                saved.append({**request.post_data_json, "_id": "fixture", "__v": 0, "status": "draft"})
            data = saved
        route.fulfill(status=200, content_type="application/json",
                      headers=headers, body=json.dumps(data))

    page.route("**/api/**", fixture)
    page.goto(ORIGIN + "/workflows")
    page.get_by_role("button", name="New workflow").click()
    page.get_by_label("Workflow name").fill("Review draft")
    page.get_by_label("Prompt").fill("Prepare a summary")
    page.get_by_role("button", name="+ Approval").click()
    expect(page.locator(".react-flow__node")).to_have_count(3)
    page.get_by_role("button", name="Save workflow").click()
    expect(page.get_by_role("heading", name="Review draft")).to_be_visible()
    assert len(saved) == 1 and len(saved[0]["edges"]) == 2
    assert saved[0]["nodes"][-1]["type"] == "approval"
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    server = subprocess.Popen(["node", "node_modules/next/dist/bin/next", "start",
                               "-H", "127.0.0.1", "-p", "34329"])
    try:
        for _ in range(60):
            if server.poll() is not None:
                raise RuntimeError("Dashboard exited")
            try:
                with urlopen(ORIGIN, timeout=1):
                    break
            except OSError:
                time.sleep(0.2)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel=os.getenv("BROWSER_CHANNEL", "chrome"))
            for width in (1440, 390):
                exercise(browser, width)
                print("Workflow editor passed at width", width)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
