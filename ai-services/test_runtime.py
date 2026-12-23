import os
import tempfile
import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from langchain_core.documents import Document
from langchain_core.language_models.fake_chat_models import FakeListChatModel

from app.main import app
from app.agents.tools.calculator_tool import calculator_tool
from app.agents.tools.tool_registry import get_tools_by_name
from app.rag.services import retrieval_service as retrieval


class Encoder:
    def encode(self, texts, **kwargs):
        return np.ones(384 if isinstance(texts, str) else (len(texts), 384))


class RuntimeTests(unittest.TestCase):
    def test_permissions(self):
        self.assertEqual(get_tools_by_name([]), [])
        self.assertEqual(get_tools_by_name(["database", "read_file"]), [])
        self.assertEqual(calculator_tool("4 * (7 - 2)"), "20")
        for value in ("name", "x()", "2 ** 99999999"):
            self.assertIn("Invalid", calculator_tool(value))

    @patch.dict(os.environ, {"AI_SERVICE_SECRET": "x" * 32})
    @patch("app.agents.orchestrator.langgraph_agent.build_model")
    def test_authenticated_stream(self, build):
        build.return_value = FakeListChatModel(responses=["hello world"])
        with TestClient(app) as client:
            body = dict(user_id="a" * 24, message="hello", api_key="fake", provider="gemini", model="test")
            self.assertEqual(client.post("/agents/run", json=body).status_code, 401)
            client.headers["Authorization"] = "Bearer " + "x" * 32
            with tempfile.TemporaryDirectory() as folder, patch.dict(
                os.environ, {"CHECKPOINT_PATH": os.path.join(folder, "test.sqlite")}
            ):
                body["conversation_id"] = "b" * 24
                response = client.post("/agents/stream", json=body)
                body["history"] = [{"role": "assistant", "content": "hello world"}]
                self.assertEqual(client.post("/agents/run", json=body).json()["response"], "hello world")
                self.assertTrue(os.path.getsize(os.environ["CHECKPOINT_PATH"]) > 0)
                body.pop("conversation_id")
            self.assertIn('"done": true', response.text)
            self.assertEqual(client.post("/agents/run", json=body).json()["response"], "hello world")

    @patch.dict(os.environ, {"QDRANT_PATH": ":memory:"})
    @patch.object(retrieval, "encoder", return_value=Encoder())
    def test_document_isolation_and_deletion(self, _encoder):
        retrieval.store.cache_clear()
        self.addCleanup(retrieval.store.cache_clear)
        docs = [Document(page_content="private")]
        retrieval.index_document(docs, "owner", "file", "agent", "source")
        self.assertEqual(retrieval.retrieve_context("query", "other", "agent"), "")
        self.assertEqual(retrieval.retrieve_context("query", "owner", "other"), "")
        self.assertIn("private", retrieval.retrieve_context("query", "owner", "agent"))
        self.assertEqual(retrieval.preview("stranger", "file"), [])
        self.assertEqual(retrieval.preview("owner", "file")[0]["text"], "private")
        retrieval.index_document([Document(page_content="Invoice A3927")], "owner", "bill", "shared", "bill.txt")
        result = retrieval.retrieve_context("A3927", "owner", "agent")
        self.assertTrue(result.startswith("Invoice A3927"))
        retrieval.delete_document("owner", "bill")
        retrieval.delete_document("owner", "file")
        self.assertEqual(retrieval.retrieve_context("query", "owner", "agent"), "")

    @patch.dict(os.environ, {"AI_SERVICE_SECRET": "x" * 32, "QDRANT_PATH": ":memory:"})
    @patch.object(retrieval, "encoder", return_value=Encoder())
    def test_health_and_rag_validation(self, _encoder):
        retrieval.store.cache_clear()
        self.addCleanup(retrieval.store.cache_clear)
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(client.get("/").status_code, 401)
            client.headers["Authorization"] = "Bearer " + "x" * 32
            self.assertEqual(client.get("/").status_code, 200)
            self.assertEqual(client.delete("/rag/bad/bad").status_code, 400)
            self.assertEqual(client.get("/rag/bad/bad/preview").status_code, 400)
            self.assertEqual(client.post("/rag/search", json={"user_id": "bad", "query": "hi"}).status_code, 422)
            bad_upload = client.post(
                "/rag/upload",
                files={"file": ("malware.exe", b"abc", "application/octet-stream")},
                data={"user_id": "a" * 24, "upload_id": "b" * 24},
            )
            self.assertEqual(bad_upload.status_code, 422)
            empty_upload = client.post(
                "/rag/upload",
                files={"file": ("empty.txt", b"", "text/plain")},
                data={"user_id": "a" * 24, "upload_id": "b" * 24},
            )
            self.assertEqual(empty_upload.status_code, 422)
            ok = client.post(
                "/rag/search",
                json={"user_id": "a" * 24, "query": "invoice"},
            )
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.json(), {"context": ""})
