# Custom Python Backend + NVIDIA Audio2Face + MetaHuman LiveLink

Full-ownership Python server running:
1. **Whisper (`faster-whisper`)** — Local Speech-to-Text (`POST /api/python/stt`)
2. **LangChain + ChromaDB (`rag_hotel.py`)** — Grounded Hotel Knowledge Base & Reservation Extraction (`POST /api/python/hotel/sync`, `POST /api/python/pipeline`)
3. **ElevenLabs** — Low-latency neural voice synthesis (`pcm_16000`)
4. **NVIDIA Audio2Face gRPC (`a2f_client.py`)** — Streams audio + emotion parameters (`[SMILE]`, `[EMPATHETIC]`, `[SURPRISED]`, `[NEUTRAL]`) to Audio2Face Headless / ACE (`127.0.0.1:50051`)
5. **Unreal Engine 5 MetaHuman LiveLink** — Transmits 52 Apple ARKit facial blendshape weights via UDP (`127.0.0.1:11111`) and WebSocket (`/ws/audio2face`).

## Quick Start

```bash
cd python_backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your GEMINI_API_KEY / OPENAI_API_KEY and ELEVENLABS_API_KEY
```

### Generate NVIDIA Audio2Face gRPC Stubs
```bash
python -m grpc_tools.protoc -I./proto --python_out=./proto --grpc_python_out=./proto ./proto/audio2face.proto
```

### Run the FastAPI Server
```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### Connect from the Receptionist Web App
1. Open the **Audio2Face & Python** tab in the right inspector.
2. Enter your Python server URL (default `http://localhost:8000`) and click **Connect & Sync Hotel**.
3. Your hotel rooms, rates, and handbook are pushed into ChromaDB via LangChain, and every spoken reply streams to ElevenLabs -> NVIDIA Audio2Face -> Unreal MetaHuman LiveLink + the live web 3D avatar.
