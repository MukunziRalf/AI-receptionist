export interface GeminiLiveSessionConfig {
  companyName: string;
  receptionistName: string;
  receptionistTitle: string;
  targetLanguage: string;
  hotelGuide: string;
  rooms: Array<{
    name: string;
    ratePerNight: number;
    maxGuests: number;
    beds: string;
    amenities: string;
  }>;
  voiceName?: string;
  voiceGender?: 'female' | 'male';
}

export interface GeminiLiveBookingDraft {
  shouldBook: boolean;
  guestName: string;
  roomType: string;
  checkInDate: string;
  checkOutDate: string;
  guests?: number;
  specialRequests?: string;
}

export interface GeminiLiveCallbacks {
  onReady: () => void;
  onAudioLevel: (jawOpen01: number, isSpeaking: boolean) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onExpression?: (emotion: string, intensity: number) => void;
  onReservation?: (booking: GeminiLiveBookingDraft) => void;
  onInterrupted?: () => void;
  onTurnComplete: (fullOutputText: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

function floatToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(Math.floor(len / 2));
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private nextStartTime = 0;
  private levelRaf = 0;
  private outputBufferText = '';
  private closed = false;
  private noiseFloor = 0.011;
  private consecutiveFgFrames = 0;
  private hangoverFrames = 0;
  private readonly callbacks: GeminiLiveCallbacks;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(config: GeminiLiveSessionConfig): Promise<void> {
    this.closed = false;
    this.noiseFloor = 0.011;
    this.consecutiveFgFrames = 0;
    this.hangoverFrames = 0;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
    this.ws = ws;

    this.inputCtx = new AudioContext({ sampleRate: 16000 });
    this.outputCtx = new AudioContext({ sampleRate: 24000 });
    this.analyser = this.outputCtx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.45;
    this.analyser.connect(this.outputCtx.destination);

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.micStream = stream;

    const source = this.inputCtx.createMediaStreamSource(stream);
    // High-pass filter rejects low rumble, HVAC, table bumps & far room reverberation
    const highPass = this.inputCtx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 140;
    highPass.Q.value = 0.7;
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    this.processor = processor;
    source.connect(highPass);
    highPass.connect(processor);
    processor.connect(this.inputCtx.destination);

    const silentFrame = new Float32Array(4096);
    processor.onaudioprocess = (ev) => {
      if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const samples = ev.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) {
        sumSq += samples[i] * samples[i];
      }
      const rms = Math.sqrt(sumSq / samples.length);

      // Keep gating active for 450ms after AI audio ends so speaker reverb tail never interrupts/echoes
      const aiIsSpeaking = Boolean(
        this.outputCtx && this.outputCtx.currentTime < this.nextStartTime + 0.45
      );
      if (aiIsSpeaking) {
        // Only allow genuinely loud, sustained close-range speech to break in during an active answer
        const bargeInThreshold = Math.max(0.11, this.noiseFloor * 5.0);
        if (rms >= bargeInThreshold) {
          this.consecutiveFgFrames += 1;
        } else {
          this.consecutiveFgFrames = 0;
          this.hangoverFrames = 0;
        }
        const allowBargeIn = this.consecutiveFgFrames >= 4;
        const pcmBase64 = floatToPcm16Base64(allowBargeIn ? samples : silentFrame);
        this.ws.send(JSON.stringify({ audio: pcmBase64 }));
        return;
      }

      const foregroundThreshold = Math.max(0.032, this.noiseFloor * 2.7);
      if (rms < foregroundThreshold * 0.8) {
        this.noiseFloor = Math.min(0.055, Math.max(0.008, this.noiseFloor * 0.94 + rms * 0.06));
      }

      if (rms >= foregroundThreshold) {
        this.consecutiveFgFrames += 1;
        if (this.consecutiveFgFrames >= 2) {
          this.hangoverFrames = 4;
        }
      } else {
        this.consecutiveFgFrames = 0;
        if (this.hangoverFrames > 0) {
          this.hangoverFrames -= 1;
        }
      }

      const gatedSamples =
        this.consecutiveFgFrames >= 2 || this.hangoverFrames > 0 ? samples : silentFrame;
      const pcmBase64 = floatToPcm16Base64(gatedSamples);
      this.ws.send(JSON.stringify({ audio: pcmBase64 }));
    };

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);
    const sampleAudioLevel = () => {
      if (this.closed) return;
      if (this.analyser && this.outputCtx) {
        this.analyser.getByteFrequencyData(freqData);
        // Vocal formant band (bins 2..28 ~ 200Hz..2.8kHz)
        let sum = 0;
        const startBin = 2;
        const endBin = Math.min(28, freqData.length);
        for (let i = startBin; i < endBin; i++) {
          sum += freqData[i];
        }
        const avg = sum / Math.max(1, endBin - startBin);
        const speaking = this.outputCtx.currentTime < this.nextStartTime + 0.08 && avg > 8;
        const jawOpen = speaking ? Math.min(0.9, Math.max(0.08, (avg - 8) / 85)) : 0;
        this.callbacks.onAudioLevel(jawOpen, speaking);
      }
      this.levelRaf = requestAnimationFrame(sampleAudioLevel);
    };
    this.levelRaf = requestAnimationFrame(sampleAudioLevel);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'setup', setup: config }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          audio?: string;
          text?: string;
          emotion?: string;
          intensity?: number;
          booking?: GeminiLiveBookingDraft;
          error?: string;
        };
        if (msg.type === 'ready') {
          this.callbacks.onReady();
        } else if (msg.type === 'audio' && msg.audio) {
          this.enqueuePcmChunk(msg.audio);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          this.callbacks.onInputTranscript(msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          this.outputBufferText += msg.text;
          this.callbacks.onOutputTranscript(this.outputBufferText);
        } else if (msg.type === 'expression' && msg.emotion) {
          this.callbacks.onExpression?.(
            msg.emotion,
            typeof msg.intensity === 'number' ? msg.intensity : 0.85
          );
        } else if (msg.type === 'reservation' && msg.booking?.shouldBook) {
          this.callbacks.onReservation?.(msg.booking);
        } else if (msg.type === 'interrupted') {
          this.interruptPlayback();
          this.callbacks.onInterrupted?.();
        } else if (msg.type === 'turnComplete') {
          const completed = this.outputBufferText.trim();
          this.outputBufferText = '';
          this.callbacks.onTurnComplete(completed);
        } else if (msg.type === 'error' && msg.error) {
          this.callbacks.onError(msg.error);
        } else if (msg.type === 'closed') {
          this.callbacks.onClose();
        }
      } catch {
        // Ignore malformed server payload
      }
    };

    ws.onerror = () => {
      if (!this.closed) {
        this.callbacks.onError('Unable to establish Gemini Live voice stream.');
      }
    };

    ws.onclose = () => {
      if (!this.closed) {
        this.callbacks.onClose();
      }
    };
  }

  sendText(text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && text.trim()) {
      this.interruptPlayback();
      this.ws.send(JSON.stringify({ text: text.trim() }));
    }
  }

  interruptPlayback(): void {
    this.clearPlaybackQueue();
    this.outputBufferText = '';
    this.callbacks.onAudioLevel(0, false);
  }

  private enqueuePcmChunk(base64Audio: string): void {
    if (!this.outputCtx || !this.analyser) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }
    const samples = base64Pcm16ToFloat32(base64Audio);
    if (samples.length === 0) return;

    const audioBuffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.getChannelData(0).set(samples);

    const src = this.outputCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.analyser);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + audioBuffer.duration;
    this.activeSources.push(src);
    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
    };
  }

  private clearPlaybackQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped buffer
      }
    }
    this.activeSources = [];
    this.nextStartTime = 0;
  }

  disconnect(): void {
    this.closed = true;
    cancelAnimationFrame(this.levelRaf);
    this.clearPlaybackQueue();
    this.processor?.disconnect();
    this.processor = null;
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    try {
      this.ws?.close();
    } catch {
      // Ignore close failure
    }
    this.ws = null;
    void this.inputCtx?.close();
    void this.outputCtx?.close();
    this.inputCtx = null;
    this.outputCtx = null;
    this.analyser = null;
    this.callbacks.onAudioLevel(0, false);
  }
}
