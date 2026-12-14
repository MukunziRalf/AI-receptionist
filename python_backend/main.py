"""
Full-Ownership AI Hotel Receptionist Python Backend
Pipeline: Faster-Whisper (STT) -> LangChain + ChromaDB (Hotel RAG) -> ElevenLabs (TTS) -> NVIDIA Audio2Face (gRPC) -> MetaHuman LiveLink (UDP)
"""

from __future__ import annotations

import asyncio
import base64
import io
import os
import tempfile
import wave
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from a2f_client import Audio2FaceLiveLinkBridge
from rag_hotel import HotelLangChainBrain

load_dotenv()

app = FastAPI(
    title="Hotel Receptionist Python Backend + NVIDIA Audio2Face",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

hotel_brain = HotelLangChainBrain()
a2f_bridge = Audio2FaceLiveLinkBridge()

_whisper_model: Any = None
_ws_clients: List[WebSocket] = []


def get_whisper_model() -> Any:
    global _whisper_model
    if _whisper_model is None:
        from faster_whisper import WhisperModel

        model_size = os.getenv("WHISPER_MODEL", "base")
        device = os.getenv("WHISPER_DEVICE", "cpu")
        _whisper_model = WhisperModel(model_size, device=device, compute_type="int8")
    return _whisper_model


class HotelSyncRequest(BaseModel):
    hotelName: str
    receptionistTitle: str = "Hotel Receptionist & Concierge"
    rawDocument: str
    rooms: List[Dict[str, Any]] = []


class ChatPipelineRequest(BaseModel):
    message: str
    targetLanguage: str = "auto"
    history: List[Dict[str, str]] = []
    generateVoice: bool = True
    streamToAudio2Face: bool = True


class TtsAudio2FaceRequest(BaseModel):
    text: str
    emotionTag: str = "SMILE"
    streamToLiveLink: bool = True


async def synthesize_elevenlabs_pcm16(text: str) -> bytes:
    api_key = os.getenv("ELEVENLABS_API_KEY", "").strip()
    voice_id = os.getenv("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
    model_id = os.getenv("ELEVENLABS_MODEL_ID", "eleven_turbo_v2_5")

    if not api_key or api_key.startswith("YOUR_"):
        raise RuntimeError("ELEVENLABS_API_KEY is not configured in python_backend/.env")

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=pcm_16000"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "text": text,
        "model_id": model_id,
        "voice_settings": {
            "stability": 0.45,
            "similarity_boost": 0.78,
        },
    }
    async with httpx.AsyncClient(timeout=25.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        return resp.content


def pcm16_to_wav_base64(pcm16_bytes: bytes, sample_rate: int = 16000) -> str:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm16_bytes)
    return base64.b64encode(buf.getvalue()).decode("ascii")


async def broadcast_arkit_frames(frames: List[Dict[str, float]], fps: int = 30) -> None:
    delay = 1.0 / max(1, fps)
    for frame in frames:
        a2f_bridge.send_livelink_udp_frame(frame)
        dead: List[WebSocket] = []
        for ws in _ws_clients:
            try:
                await ws.send_json({"type": "arkit_frame", "weights": frame})
            except Exception:
                dead.append(ws)
        for ws in dead:
            if ws in _ws_clients:
                _ws_clients.remove(ws)
        await asyncio.sleep(delay)


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "whisperModel": os.getenv("WHISPER_MODEL", "base"),
        "llmProvider": os.getenv("LLM_PROVIDER", "gemini"),
        "elevenLabsConfigured": bool(
            os.getenv("ELEVENLABS_API_KEY")
            and not os.getenv("ELEVENLABS_API_KEY", "").startswith("YOUR_")
        ),
        "hotelName": hotel_brain.hotel_name,
        "indexedChunks": len(hotel_brain.chunks),
        "audio2FaceTarget": a2f_bridge.a2f_target,
        "audio2FaceReachable": a2f_bridge.check_a2f_grpc_reachable(),
        "liveLinkTarget": f"{a2f_bridge.livelink_host}:{a2f_bridge.livelink_port}",
        "liveLinkSubject": a2f_bridge.subject_name,
    }


@app.post("/api/python/hotel/sync")
def sync_hotel(req: HotelSyncRequest) -> Dict[str, Any]:
    count = hotel_brain.sync_hotel_knowledge(
        hotel_name=req.hotelName,
        receptionist_title=req.receptionistTitle,
        raw_document=req.rawDocument,
        rooms=req.rooms,
    )
    return {
        "ok": True,
        "hotelName": hotel_brain.hotel_name,
        "indexedChunks": count,
    }


@app.post("/api/python/stt")
async def transcribe_whisper(audio: UploadFile = File(...)) -> Dict[str, Any]:
    raw = await audio.read()
    with tempfile.NamedTemporaryFile(suffix=".webm", delete=True) as tmp:
        tmp.write(raw)
        tmp.flush()
        model = get_whisper_model()
        segments, info = model.transcribe(tmp.name, beam_size=1)
        transcript = " ".join(seg.text.strip() for seg in segments).strip()
    return {
        "transcript": transcript,
        "language": getattr(info, "language", "en"),
        "engine": "faster-whisper",
    }


@app.post("/api/python/tts")
async def tts_and_audio2face(req: TtsAudio2FaceRequest) -> Dict[str, Any]:
    pcm16 = await synthesize_elevenlabs_pcm16(req.text)
    a2f_result = a2f_bridge.stream_pcm_to_a2f_and_livelink(
        pcm16_bytes=pcm16,
        sample_rate=16000,
        emotion_tag=req.emotionTag,
    )
    if req.streamToLiveLink and a2f_result["frames"]:
        asyncio.create_task(
            broadcast_arkit_frames(a2f_result["frames"], fps=a2f_result["fps"])
        )

    return {
        "audioBase64": pcm16_to_wav_base64(pcm16, 16000),
        "mimeType": "audio/wav",
        "audio2face": {
            "mode": a2f_result["mode"],
            "frameCount": a2f_result["frameCount"],
            "livelinkTarget": a2f_result["livelinkTarget"],
        },
        "frames": a2f_result["frames"],
    }


@app.post("/api/python/pipeline")
async def full_receptionist_pipeline(req: ChatPipelineRequest) -> Dict[str, Any]:
    brain_out = hotel_brain.answer_guest(
        message=req.message,
        target_language=req.targetLanguage,
        history=req.history,
    )
    reply_text = str(brain_out.get("reply", ""))
    emotion_tag = str(brain_out.get("emotionTag", "SMILE"))

    audio_b64: Optional[str] = None
    a2f_meta: Optional[Dict[str, Any]] = None
    arkit_frames: List[Dict[str, float]] = []

    if req.generateVoice and reply_text:
        try:
            pcm16 = await synthesize_elevenlabs_pcm16(reply_text)
            audio_b64 = pcm16_to_wav_base64(pcm16, 16000)
            if req.streamToAudio2Face:
                a2f_res = a2f_bridge.stream_pcm_to_a2f_and_livelink(
                    pcm16_bytes=pcm16,
                    sample_rate=16000,
                    emotion_tag=emotion_tag,
                )
                arkit_frames = a2f_res["frames"]
                a2f_meta = {
                    "mode": a2f_res["mode"],
                    "frameCount": a2f_res["frameCount"],
                    "livelinkTarget": a2f_res["livelinkTarget"],
                }
                if arkit_frames:
                    asyncio.create_task(
                        broadcast_arkit_frames(arkit_frames, fps=a2f_res["fps"])
                    )
        except Exception as exc:
            a2f_meta = {"mode": "tts_skipped", "reason": str(exc)}

    return {
        **brain_out,
        "audioBase64": audio_b64,
        "audio2face": a2f_meta,
        "arkitFrames": arkit_frames,
    }


@app.websocket("/ws/audio2face")
async def websocket_audio2face(ws: WebSocket) -> None:
    await ws.accept()
    _ws_clients.append(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        if ws in _ws_clients:
            _ws_clients.remove(ws)
