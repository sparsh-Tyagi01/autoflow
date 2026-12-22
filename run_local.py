"""Start the development workspace on loopback, including private databases."""
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess
import time
from urllib.request import urlopen, Request

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent
DATA = ROOT / ".local"
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
AI = ROOT / "ai-services"
HOST = "127.0.0.1"


def ready(port):
    try:
        with socket.create_connection((HOST, port), timeout=0.5):
            return True
    except OSError:
        return False


def check_processes(children):
    for child in children:
        if child.poll() is not None:
            raise SystemExit(f"{child.args[0]} exited with code {child.returncode}")


def main():
    os.umask(0o077)
    for port in [3000, 8080, 8000, 27027, 6389]:
        if ready(port):
            raise SystemExit(f"Port {port} in use. Stop the conflicting process first.")
    for command in ("node", "redis-server"):
        if not shutil.which(command):
            raise SystemExit(f"Install {command} before starting AutoFlow.")
    DATA.mkdir(exist_ok=True)
    DATA.chmod(0o700)
    for folder in ("mongo", "redis", "uploads"):
        (DATA / folder).mkdir(exist_ok=True)
    env_file = DATA / "secrets.env"
    if not env_file.exists():
        with env_file.open("x") as file:
            for key in ("JWT_SECRET", "AI_SERVICE_SECRET", "CREDENTIAL_KEY"):
                file.write(f"{key}={secrets.token_hex(32)}\n")
    keys = dotenv_values(env_file)
    mongo = subprocess.check_output([
        "node", "-e",
        "require('mongodb-memory-server-core').MongoBinary.getPath({version:'7.0.24'}).then(console.log)"
    ], cwd=BACKEND, text=True).strip().splitlines()[-1]
    subprocess.run(["npm", "run", "build"], cwd=BACKEND, check=True)
    children = []

    def start(directory, port, args, **env):
        child = subprocess.Popen(args, cwd=directory, env={**os.environ, **env},
                                 start_new_session=True)
        children.append(child)
        for _ in range(300):
            check_processes(children)
            if ready(port):
                return
            time.sleep(0.2)
        raise SystemExit(f"Timed out starting {args[0]}")

    try:
        start(ROOT, 27027, [mongo, "--bind_ip", HOST, "--port", "27027", "--dbpath",
                            str(DATA / "mongo"), "--logpath", str(DATA / "mongo.log"), "--logappend"])
        start(ROOT, 6389, ["redis-server", "--bind", HOST, "--port", "6389", "--dir",
                           str(DATA / "redis"), "--appendonly", "yes"])
        start(AI, 8000, [str(ROOT / ".venv/bin/python"), "-m", "uvicorn", "app.main:app",
                         "--host", HOST, "--port", "8000"], HF_HUB_DISABLE_XET="1", AI_SERVICE_SECRET=keys["AI_SERVICE_SECRET"],
              QDRANT_PATH=str(DATA / "vectors"), CHECKPOINT_PATH=str(DATA / "checkpoints.sqlite"))
        start(BACKEND, 8080, ["node", "dist/server.js"], **keys, PORT="8080", HOST=HOST,
              NODE_ENV="development", CLIENT_URL="http://localhost:3000",
              MONGO_URI="mongodb://127.0.0.1:27027/autoflow", REDIS_URL="redis://127.0.0.1:6389",
              UPLOAD_DIR=str(DATA / "uploads"), AI_SERVICE_URL="http://127.0.0.1:8000")
        start(FRONTEND, 3000, ["node", "node_modules/next/dist/bin/next", "dev", "-H", HOST,
                               "-p", "3000"], NEXT_PUBLIC_API_URL="http://localhost:8080/api",
              NEXT_PUBLIC_SOCKET_URL="http://localhost:8080")
        request = Request("http://127.0.0.1:8000/", headers={
            "Authorization": "Bearer " + keys["AI_SERVICE_SECRET"]})
        for url in (request, "http://127.0.0.1:8080/", "http://127.0.0.1:3000/"):
            with urlopen(url, timeout=90):
                pass
        print("AutoFlow ready at http://localhost:3000   (Ctrl+C to stop)", flush=True)
        while True:
            check_processes(children)
            time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for child in reversed(children):
            if child.poll() is None:
                os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    os.killpg(child.pid, signal.SIGKILL)
                    child.wait()


if __name__ == "__main__":
    signal.signal(signal.SIGHUP, signal.default_int_handler)
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    main()
