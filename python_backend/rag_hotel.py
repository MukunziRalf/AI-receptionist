"""LangChain Hotel Knowledge Base (ChromaDB) & Receptionist Reasoning."""

from __future__ import annotations

import json
import os
import re
from datetime import date
from typing import Any, Dict, List, Optional

from langchain_text_splitters import RecursiveCharacterTextSplitter

try:
    from langchain_community.vectorstores import Chroma
    from langchain_core.documents import Document
    from langchain_core.embeddings import Embeddings
except ImportError:  # pragma: no cover
    Chroma = None  # type: ignore
    Document = None  # type: ignore
    Embeddings = object  # type: ignore

try:
    from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings
except ImportError:  # pragma: no cover
    ChatGoogleGenerativeAI = None  # type: ignore
    GoogleGenerativeAIEmbeddings = None  # type: ignore

try:
    from langchain_openai import ChatOpenAI, OpenAIEmbeddings
except ImportError:  # pragma: no cover
    ChatOpenAI = None  # type: ignore
    OpenAIEmbeddings = None  # type: ignore


class SimpleHashEmbeddings(Embeddings):  # type: ignore
    """Deterministic zero-network embedding fallback when cloud embedding keys are unset."""

    def __init__(self, dim: int = 128) -> None:
        self.dim = dim

    def _embed(self, text: str) -> List[float]:
        vec = [0.0] * self.dim
        for tok in re.findall(r"[a-z0-9]+", text.lower()):
            idx = hash(tok) % self.dim
            vec[idx] += 1.0
        norm = sum(v * v for v in vec) ** 0.5 or 1.0
        return [v / norm for v in vec]

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> List[float]:
        return self._embed(text)


class HotelLangChainBrain:
    def __init__(self, persist_dir: str = "./chroma_hotel_db") -> None:
        self.persist_dir = persist_dir
        self.hotel_name = "Aurora Grand Hotel"
        self.receptionist_title = "Hotel Receptionist & Concierge"
        self.raw_document = ""
        self.rooms: List[Dict[str, Any]] = []
        self.chunks: List[str] = []
        self.vectorstore: Any = None
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=650,
            chunk_overlap=90,
            separators=["\n\n", "\n", ". ", " "],
        )

    def _build_embeddings(self) -> Any:
        provider = os.getenv("LLM_PROVIDER", "gemini").lower()
        if provider == "openai" and os.getenv("OPENAI_API_KEY") and OpenAIEmbeddings:
            return OpenAIEmbeddings(model="text-embedding-3-small")
        if os.getenv("GEMINI_API_KEY") and GoogleGenerativeAIEmbeddings:
            return GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
        return SimpleHashEmbeddings()

    def _build_llm(self) -> Any:
        provider = os.getenv("LLM_PROVIDER", "gemini").lower()
        if provider == "openai" and os.getenv("OPENAI_API_KEY") and ChatOpenAI:
            return ChatOpenAI(model="gpt-4o-mini", temperature=0.2)
        if os.getenv("GEMINI_API_KEY") and ChatGoogleGenerativeAI:
            return ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0.2)
        return None

    def sync_hotel_knowledge(
        self,
        hotel_name: str,
        receptionist_title: str,
        raw_document: str,
        rooms: Optional[List[Dict[str, Any]]] = None,
    ) -> int:
        self.hotel_name = hotel_name or self.hotel_name
        self.receptionist_title = receptionist_title or self.receptionist_title
        self.raw_document = raw_document or ""
        self.rooms = rooms or []
        self.chunks = [c.strip() for c in self.splitter.split_text(self.raw_document) if c.strip()]

        if Chroma and Document and self.chunks:
            docs = [
                Document(page_content=chunk, metadata={"hotel": self.hotel_name, "idx": i})
                for i, chunk in enumerate(self.chunks)
            ]
            self.vectorstore = Chroma.from_documents(
                documents=docs,
                embedding=self._build_embeddings(),
                collection_name="hotel_knowledge",
            )
        return len(self.chunks)

    def retrieve(self, query: str, k: int = 4) -> List[str]:
        if self.vectorstore is not None:
            results = self.vectorstore.similarity_search(query, k=k)
            return [doc.page_content for doc in results]
        # Lexical fallback
        q_words = set(re.findall(r"[a-z0-9]{3,}", query.lower()))
        scored = []
        for chunk in self.chunks:
            c_words = set(re.findall(r"[a-z0-9]{3,}", chunk.lower()))
            scored.append((len(q_words & c_words), chunk))
        scored.sort(key=lambda item: item[0], reverse=True)
        return [c for _, c in scored[:k]]

    def answer_guest(
        self,
        message: str,
        target_language: str = "auto",
        history: Optional[List[Dict[str, str]]] = None,
    ) -> Dict[str, Any]:
        retrieved = self.retrieve(message, k=4)
        context_text = "\n\n".join(retrieved) if retrieved else self.raw_document[:3000]
        rooms_text = "\n".join(
            f"- {r.get('name')}: ${r.get('ratePerNight')}/night (max {r.get('maxGuests')} guests)"
            for r in self.rooms
        )

        llm = self._build_llm()
        if llm is None:
            snippet = retrieved[0] if retrieved else f"Welcome to {self.hotel_name}."
            return {
                "reply": f"{snippet} How else may I assist you at {self.hotel_name}?",
                "emotionTag": "SMILE",
                "detectedLanguage": "en" if target_language == "auto" else target_language,
                "retrievedChunks": retrieved,
                "reservationBooking": {"shouldBook": False},
            }

        system_prompt = (
            f"You are Elena, the {self.receptionist_title} at {self.hotel_name}.\n"
            f"TODAY'S DATE: {date.today().isoformat()}\n"
            f"Answer using ONLY the retrieved hotel context and room list below. "
            f"If the guest asks to book a room and provides guestName, roomType, checkInDate (YYYY-MM-DD), and checkOutDate (YYYY-MM-DD), "
            f"set reservationBooking.shouldBook=true; otherwise ask politely for missing details.\n"
            f"Return valid JSON only with keys: reply, emotionTag (SMILE|EMPATHETIC|SURPRISED|NEUTRAL), "
            f"detectedLanguage, reservationBooking (object with shouldBook, guestName, roomType, checkInDate, checkOutDate, guests).\n\n"
            f"ROOM INVENTORY:\n{rooms_text}\n\n"
            f"RETRIEVED HOTEL KNOWLEDGE:\n{context_text}"
        )

        hist_lines = "\n".join(
            f"{t.get('role', 'guest')}: {t.get('text', '')}" for t in (history or [])[-6:]
        )
        user_prompt = f"{hist_lines}\nGuest: {message}".strip()
        lang_hint = (
            "Reply in the guest's language."
            if target_language == "auto"
            else f"Reply in language code '{target_language}'."
        )

        resp = llm.invoke(
            [
                ("system", f"{system_prompt}\n{lang_hint}"),
                ("human", user_prompt),
            ]
        )
        raw = str(getattr(resp, "content", "")).strip()
        json_match = re.search(r"\{.*\}", raw, re.DOTALL)
        if json_match:
            try:
                parsed = json.loads(json_match.group(0))
                parsed["retrievedChunks"] = retrieved
                return parsed
            except json.JSONDecodeError:
                pass

        return {
            "reply": raw or f"Welcome to {self.hotel_name}. How may I help you today?",
            "emotionTag": "SMILE",
            "detectedLanguage": "en" if target_language == "auto" else target_language,
            "retrievedChunks": retrieved,
            "reservationBooking": {"shouldBook": False},
        }
