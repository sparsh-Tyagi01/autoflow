import os
from functools import lru_cache
from threading import RLock
from uuid import uuid5, NAMESPACE_URL

from qdrant_client import QdrantClient, models

COLLECTION = "autoflow_bge_v15"
lock = RLock()


@lru_cache(maxsize=1)
def store():
    client = QdrantClient(path=os.getenv("QDRANT_PATH", "./qdrant_data"))
    if not client.collection_exists(COLLECTION):
        client.create_collection(COLLECTION, vectors_config=models.VectorParams(
            size=384, distance=models.Distance.COSINE))
    return client


@lru_cache(maxsize=1)
def encoder():
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer("BAAI/bge-small-en-v1.5", device="cpu")


def matches(field, value):
    return models.FieldCondition(key=field, match=models.MatchValue(value=value))


def delete_document(user_id, upload_id):
    with lock:
        store().delete(COLLECTION, models.Filter(must=[
            matches("user", user_id), matches("upload", upload_id)]), wait=True)


def index_document(documents, user_id, upload_id, agent_id, source):
    if not documents or len(documents) > 2000:
        raise ValueError("Empty or oversized document")
    with lock:
        texts = [doc.page_content for doc in documents]
        vectors = encoder().encode(texts, normalize_embeddings=True)
        points = []
        for index, (doc, vector) in enumerate(zip(documents, vectors, strict=True)):
            points.append(models.PointStruct(
                id=str(uuid5(NAMESPACE_URL, f"{user_id}/{upload_id}/{index}")),
                vector=vector.tolist(),
                payload={"user": user_id, "agent": agent_id, "upload": upload_id,
                         "source": source, "page": doc.metadata.get("page"), "text": doc.page_content}))
        client = store()
        client.upsert(COLLECTION, points=points, wait=True)
        client.delete(COLLECTION, models.Filter(
            must=[matches("user", user_id), matches("upload", upload_id)],
            must_not=[models.HasIdCondition(has_id=[point.id for point in points])],
        ), wait=True)
    return len(points)


def retrieve_context(query, user_id, agent_id=None):
    scope = [matches("agent", "shared")]
    if agent_id:
        scope.append(matches("agent", agent_id))
    with lock:
        vector = encoder().encode(query, normalize_embeddings=True)
        results = store().query_points(COLLECTION, query=vector.tolist(), limit=4,
            query_filter=models.Filter(must=[matches("user", user_id)], should=scope))
    excerpts = []
    for hit in results.points:
        data = hit.payload
        page = f", p. {data['page'] + 1}" if data["page"] is not None else ""
        excerpts.append(f"{data['text']}\n[Source: {data['source']}{page}]")
    return "\n\n".join(excerpts)
