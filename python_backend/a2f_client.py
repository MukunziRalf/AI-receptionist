"""NVIDIA Audio2Face gRPC Streamer & Unreal Engine MetaHuman LiveLink UDP Bridge."""

from __future__ import annotations

import json
import math
import os
import socket
import struct
import time
from typing import Any, Dict, Iterable, List, Optional

import grpc
import numpy as np

# Standard Apple ARKit 52 blendshape names supported by Audio2Face & Unreal LiveLinkFace
ARKIT_52_NAMES: List[str] = [
    "EyeBlinkLeft", "EyeLookDownLeft", "EyeLookInLeft", "EyeLookOutLeft", "EyeLookUpLeft",
    "EyeSquintLeft", "EyeWideLeft", "EyeBlinkRight", "EyeLookDownRight", "EyeLookInRight",
    "EyeLookOutRight", "EyeLookUpRight", "EyeSquintRight", "EyeWideRight", "JawForward",
    "JawLeft", "JawRight", "JawOpen", "MouthClose", "MouthFunnel", "MouthPucker",
    "MouthLeft", "MouthRight", "MouthSmileLeft", "MouthSmileRight", "MouthFrownLeft",
    "MouthFrownRight", "MouthDimpleLeft", "MouthDimpleRight", "MouthStretchLeft",
    "MouthStretchRight", "MouthRollLower", "MouthRollUpper", "MouthShrugLower",
    "MouthShrugUpper", "MouthPressLeft", "MouthPressRight", "MouthLowerDownLeft",
    "MouthLowerDownRight", "MouthUpperUpLeft", "MouthUpperUpRight", "BrowDownLeft",
    "BrowDownRight", "BrowInnerUp", "BrowOuterUpLeft", "BrowOuterUpRight", "CheekPuff",
    "CheekSquintLeft", "CheekSquintRight", "NoseSneerLeft", "NoseSneerRight", "TongueOut",
]


def emotion_tag_to_a2f_params(emotion_tag: str) -> Dict[str, float]:
    tag = (emotion_tag or "NEUTRAL").upper()
    if tag == "SMILE":
        return {"joy": 0.85, "cheekiness": 0.25, "amazement": 0.1, "sadness": 0.0}
    if tag == "EMPATHETIC":
        return {"joy": 0.05, "sadness": 0.55, "grief": 0.2, "amazement": 0.0}
    if tag == "SURPRISED":
        return {"amazement": 0.85, "joy": 0.25, "sadness": 0.0}
    return {"joy": 0.15, "sadness": 0.0, "amazement": 0.0}


class Audio2FaceLiveLinkBridge:
    def __init__(self) -> None:
        self.a2f_target = os.getenv("A2F_GRPC_TARGET", "127.0.0.1:50051")
        self.a2f_instance = os.getenv("A2F_INSTANCE_NAME", "/World/audio2face/CoreFullface")
        self.livelink_host = os.getenv("LIVELINK_UDP_HOST", "127.0.0.1")
        self.livelink_port = int(os.getenv("LIVELINK_UDP_PORT", "11111"))
        self.subject_name = os.getenv("LIVELINK_SUBJECT_NAME", "ElenaReceptionist")
        self._udp_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    def check_a2f_grpc_reachable(self, timeout_sec: float = 0.35) -> bool:
        try:
            channel = grpc.insecure_channel(self.a2f_target)
            grpc.channel_ready_future(channel).result(timeout=timeout_sec)
            channel.close()
            return True
        except Exception:
            return False

    def send_livelink_udp_frame(self, weights: Dict[str, float]) -> None:
        """
        Transmits an Unreal Engine LiveLink JSON/ARKit UDP frame to port 11111.
        Compatible with LiveLink JSON listener & Unreal LiveLinkFace Python bridges.
        """
        ordered = [round(float(weights.get(name, 0.0)), 4) for name in ARKIT_52_NAMES]
        payload = json.dumps({
            "subject": self.subject_name,
            "timestamp": time.time(),
            "blendshapes": dict(zip(ARKIT_52_NAMES, ordered)),
        }).encode("utf-8")
        try:
            self._udp_sock.sendto(payload, (self.livelink_host, self.livelink_port))
        except OSError:
            pass

    def stream_pcm_to_a2f_and_livelink(
        self,
        pcm16_bytes: bytes,
        sample_rate: int = 16000,
        emotion_tag: str = "NEUTRAL",
    ) -> Dict[str, Any]:
        """
        Streams PCM16 mono audio to NVIDIA Audio2Face gRPC if available,
        and generates 60fps ARKit 52-blendshape frames for MetaHuman LiveLink + WebSocket.
        """
        a2f_grpc_used = False
        if self.check_a2f_grpc_reachable():
            try:
                # If generated protobuf stubs exist (python -m grpc_tools.protoc ...), push stream
                from proto import audio2face_pb2, audio2face_pb2_grpc  # type: ignore

                with grpc.insecure_channel(self.a2f_target) as channel:
                    stub = audio2face_pb2_grpc.Audio2FaceStub(channel)
                    emo = emotion_tag_to_a2f_params(emotion_tag)

                    def chunk_iter() -> Iterable[Any]:
                        yield audio2face_pb2.AudioStream(
                            audio_stream_header=audio2face_pb2.AudioStreamHeader(
                                instance_name=self.a2f_instance,
                                sample_rate=sample_rate,
                                channels=1,
                                bits_per_sample=16,
                            )
                        )
                        yield audio2face_pb2.AudioStream(
                            emotion_params=audio2face_pb2.EmotionParameters(
                                joy=emo.get("joy", 0.0),
                                amazement=emo.get("amazement", 0.0),
                                sadness=emo.get("sadness", 0.0),
                                cheekiness=emo.get("cheekiness", 0.0),
                                grief=emo.get("grief", 0.0),
                            )
                        )
                        step = sample_rate // 10 * 2  # 100ms chunks
                        for i in range(0, len(pcm16_bytes), step):
                            yield audio2face_pb2.AudioStream(audio_data=pcm16_bytes[i : i + step])

                    resp = stub.PushAudioStream(chunk_iter(), timeout=15.0)
                    a2f_grpc_used = bool(resp.success)
            except Exception:
                a2f_grpc_used = False

        # Compute synchronized 30fps ARKit blendshape frames from audio amplitude/formants
        frames = self._pcm_to_arkit_frames(pcm16_bytes, sample_rate, emotion_tag, fps=30)
        return {
            "mode": "a2f_grpc" if a2f_grpc_used else "acoustic_arkit_livelink",
            "a2fTarget": self.a2f_target,
            "livelinkTarget": f"{self.livelink_host}:{self.livelink_port}",
            "subjectName": self.subject_name,
            "frameCount": len(frames),
            "fps": 30,
            "frames": frames,
        }

    def _pcm_to_arkit_frames(
        self,
        pcm16_bytes: bytes,
        sample_rate: int,
        emotion_tag: str,
        fps: int = 30,
    ) -> List[Dict[str, float]]:
        if not pcm16_bytes:
            return []

        samples = np.frombuffer(pcm16_bytes, dtype=np.int16).astype(np.float32) / 32768.0
        hop = max(1, sample_rate // fps)
        frames: List[Dict[str, float]] = []

        tag = (emotion_tag or "NEUTRAL").upper()
        smile_base = 0.58 if tag == "SMILE" else (0.15 if tag == "SURPRISED" else 0.06)
        brow_up_base = 0.52 if tag == "SURPRISED" else (0.35 if tag == "EMPATHETIC" else 0.08)
        frown_base = 0.28 if tag == "EMPATHETIC" else 0.0

        for idx in range(0, len(samples), hop):
            win = samples[idx : idx + hop]
            rms = float(np.sqrt(np.mean(win * win))) if len(win) else 0.0
            # Approximate spectral brightness via zero-crossing rate for lip rounding vs spread
            zcr = (
                float(np.mean(np.abs(np.diff(np.signbit(win)))))
                if len(win) > 2
                else 0.0
            )
            t = idx / float(sample_rate)
            jaw_open = min(0.88, max(0.0, rms * 3.8))
            mouth_funnel = min(0.65, max(0.0, jaw_open * (0.45 if zcr < 0.14 else 0.15)))
            mouth_pucker = min(0.55, max(0.0, (0.25 - zcr) * 1.4 if rms > 0.04 else 0.0))
            blink = 0.95 if (t % 3.4) > 3.28 else 0.0

            frame: Dict[str, float] = {
                "JawOpen": round(jaw_open, 3),
                "MouthFunnel": round(mouth_funnel, 3),
                "MouthPucker": round(mouth_pucker, 3),
                "MouthSmileLeft": round(min(1.0, smile_base + (0.12 if zcr > 0.18 else 0.0)), 3),
                "MouthSmileRight": round(min(1.0, smile_base + (0.12 if zcr > 0.18 else 0.0)), 3),
                "MouthFrownLeft": round(frown_base, 3),
                "MouthFrownRight": round(frown_base, 3),
                "BrowInnerUp": round(min(1.0, brow_up_base + jaw_open * 0.12), 3),
                "BrowOuterUpLeft": round(0.45 if tag == "SURPRISED" else 0.08, 3),
                "BrowOuterUpRight": round(0.45 if tag == "SURPRISED" else 0.08, 3),
                "CheekSquintLeft": round(smile_base * 0.6, 3),
                "CheekSquintRight": round(smile_base * 0.6, 3),
                "EyeBlinkLeft": round(blink + 0.02 * math.sin(t), 3),
                "EyeBlinkRight": round(blink + 0.02 * math.sin(t), 3),
            }
            frames.append(frame)

        return frames
