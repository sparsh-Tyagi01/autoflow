import os
import re
from functools import lru_cache
from threading import RLock
from uuid import uuid5, NAMESPACE_URL

from qdrant_client import QdrantClient, models

COLLECTION = "autoflow_bge_v15"
lock = RLock()
encoder_lock = RLock()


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
    return SentenceTransformer(os.getenv("AUTOFLOW_BGE_PATH", "BAAI/bge-small-en-v1.5"), device="cpu")


def terms(text):
    return set(re.findall(r"[\w-]{3,}", text.casefold()))


def matches(field, value):
    return models.FieldCondition(key=field, match=models.MatchValue(value=value))


def delete_document(user_id, upload_id):
    with lock:
        store().delete(COLLECTION, models.Filter(must=[
            matches("user", user_id), matches("upload", upload_id)]), wait=True)


def index_document(documents, user_id, upload_id, agent_id, source):
    if not documents or len(documents) > 2000:
        raise ValueError("Empty or oversized document")
    texts = [doc.page_content for doc in documents]
    with encoder_lock:
        vectors = encoder().encode(texts, normalize_embeddings=True)
    points = []
    for index, (doc, vector) in enumerate(zip(documents, vectors, strict=True)):
        points.append(models.PointStruct(
            id=str(uuid5(NAMESPACE_URL, f"{user_id}/{upload_id}/{index}")),
            vector=vector.tolist(),
            payload={"terms": sorted(terms(doc.page_content)), "index": index, "user": user_id, "agent": agent_id, "upload": upload_id,
                     "source": source, "page": doc.metadata.get("page"), "text": doc.page_content}))
    with lock:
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
    access = models.Filter(must=[matches("user", user_id)], should=scope)
    keywords = sorted(terms(query))[:64]
    with encoder_lock:
        vector = encoder().encode(query, normalize_embeddings=True)
    with lock:
        client = store()
        dense = client.query_points(COLLECTION, query=vector.tolist(), limit=16,
                                    query_filter=access).points
        candidates = {point.id: point for point in dense}
        if keywords:
            lexical, _ = client.scroll(COLLECTION, limit=64, scroll_filter=models.Filter(
                must=[access, models.FieldCondition(key="terms", match=models.MatchAny(any=keywords))]))
            for point in lexical:
                candidates.setdefault(point.id, point)

    # Exact terms help identifiers and names that are weak semantic matches.
    scores = {point.id: point.score for point in dense}

    def relevance(point):
        text = point.payload["text"]
        overlap = len(terms(text).intersection(keywords)) / max(1, len(keywords))
        return scores.get(point.id, 0) + 0.5 * overlap + int(query.casefold() in text.casefold())

    excerpts = []
    for hit in sorted(candidates.values(), key=relevance, reverse=True)[:4]:
        data = hit.payload
        page = f", p. {data['page'] + 1}" if data["page"] is not None else ""
        excerpts.append(f"{data['text']}\n[Source: {data['source']}{page}]")
    return "\n\n".join(excerpts)


def preview(user_id, upload_id):
    with lock:
        points, _ = store().scroll(COLLECTION, limit=2000, with_vectors=False,
            with_payload=["index", "text", "page"],
            scroll_filter=models.Filter(must=[matches("user", user_id), matches("upload", upload_id)]))
    return sorted((point.payload for point in points), key=lambda item: item.get("index", 0))[:10]
