from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from typing import Annotated
from fastapi import Body, APIRouter, Form, HTTPException, UploadFile

from app.rag.services.retrieval_service import delete_document, index_document

router = APIRouter()
Identifier = Annotated[str, Form(pattern="^[a-f0-9]{24}$")]


@router.post("/upload")
def upload(file: UploadFile, user_id: Identifier, upload_id: Identifier,
           agent_id: Annotated[str, Form(pattern="^(shared|[a-f0-9]{24})$")] = "shared"):
    from app.rag.loaders.pdf_loader import load_pdf
    from app.rag.loaders.text_loader import load_txt
    from app.rag.loaders.docx_loader import load_docx
    from app.rag.utils.chunker import split_documents

    loaders = {".pdf": load_pdf, ".txt": load_txt, ".md": load_txt, ".docx": load_docx}
    name = Path(file.filename or "file").name
    extension = Path(name).suffix.lower()
    if extension not in loaders or not file.size or file.size > 50 * 1024**2:
        raise HTTPException(422, "Invalid file")
    with TemporaryDirectory() as directory:
        path = Path(directory) / ("document" + extension)
        with path.open("wb") as output:
            while block := file.file.read(65536):
                output.write(block)
        try:
            if extension == ".docx":
                with ZipFile(path) as archive:
                    if sum(item.file_size for item in archive.infolist()) > 100 * 1024**2:
                        raise ValueError
            chunks = split_documents(loaders[extension](str(path)))
        except Exception:
            raise HTTPException(422, "Invalid document") from None
        return {"chunks": index_document(chunks, user_id, upload_id, agent_id, name)}


@router.delete("/{user_id}/{upload_id}")
def remove(user_id: str, upload_id: str):
    delete_document(user_id, upload_id)
    return {"deleted": True}


@router.post("/search")
def search(user_id: Annotated[str, Body()], query: Annotated[str, Body()]):
    from app.rag.services.retrieval_service import retrieve_context
    return {"context": retrieve_context(query, user_id)}


@router.get("/{user_id}/{upload_id}/preview")
def preview_document(user_id: str, upload_id: str):
    from app.rag.services.retrieval_service import preview
    return preview(user_id, upload_id)
