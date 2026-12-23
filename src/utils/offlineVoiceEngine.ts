import type { ProsodyMetrics, TrainedVoiceCommand } from '../types/companion';

// Estimate fundamental pitch (F0) in Hz via normalized autocorrelation
function estimatePitchHz(buffer: Float32Array, sampleRate: number): number {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.015) return 0;

  const minLag = Math.floor(sampleRate / 420); // 420 Hz upper bound
  const maxLag = Math.floor(sampleRate / 70);  // 70 Hz lower bound
  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i < size - lag; i++) {
      sum += buffer[i] * buffer[i + lag];
      energyA += buffer[i] * buffer[i];
      energyB += buffer[i + lag] * buffer[i + lag];
    }
    const denom = Math.sqrt(energyA * energyB);
    const corr = denom > 0 ? sum / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestCorr > 0.55 && bestLag > 0) {
    return sampleRate / bestLag;
  }
  return 0;
}

// Extract 12-band normalized spectral energy frame for local offline command matching
export function extractSpectralBands(freqBins: Uint8Array): number[] {
  const bands = 12;
  const result = new Array<number>(bands).fill(0);
  const usefulLen = Math.min(freqBins.length, 160);
  const step = Math.max(1, Math.floor(usefulLen / bands));

  let total = 0;
  for (let b = 0; b < bands; b++) {
    let sum = 0;
    const start = b * step;
    const end = Math.min(usefulLen, start + step);
    for (let i = start; i < end; i++) {
      sum += freqBins[i];
    }
    const avg = sum / Math.max(1, end - start);
    result[b] = avg;
    total += avg;
  }

  if (total > 0) {
    for (let b = 0; b < bands; b++) {
      result[b] = Number((result[b] / total).toFixed(4));
    }
  }
  return result;
}

// Dynamic Time Warping distance between two spectral frame sequences (100% on-device)
export function dtwDistance(seqA: number[][], seqB: number[][]): number {
  const n = seqA.length;
  const m = seqB.length;
  if (n === 0 || m === 0) return Infinity;

  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(Infinity)
  );
  dp[0][0] = 0;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      let dist = 0;
      const a = seqA[i - 1];
      const b = seqB[j - 1];
      for (let k = 0; k < a.length; k++) {
        const diff = a[k] - b[k];
        dist += diff * diff;
      }
      dist = Math.sqrt(dist);
      dp[i][j] = dist + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }

  return dp[n][m] / (n + m);
}

export function matchOfflineCommand(
  capturedFrames: number[][],
  commands: TrainedVoiceCommand[]
): { command: TrainedVoiceCommand; score: number } | null {
  if (capturedFrames.length < 6 || commands.length === 0) return null;

  let bestCmd: TrainedVoiceCommand | null = null;
  let bestDist = Infinity;

  for (const cmd of commands) {
    if (!cmd.frames.length) continue;
    const dist = dtwDistance(capturedFrames, cmd.frames);
    if (dist < bestDist) {
      bestDist = dist;
      bestCmd = cmd;
    }
  }

  // Reasonable threshold for normalized 12-band DTW distance
  if (bestCmd && bestDist < 0.16) {
    const score = Math.max(0.5, Math.min(0.99, 1 - bestDist / 0.2));
    return { command: bestCmd, score };
  }
  return null;
}

export interface LocalAudioPipeline {
  stop: () => void;
  getWaveformSnapshot: () => Uint8Array;
  captureCommandFrames: (durationMs?: number) => Promise<number[][]>;
}

export async function startLocalMicrophonePipeline(
  onProsody: (metrics: ProsodyMetrics) => void,
  onAcousticPhrase?: (frames: number[][]) => void
): Promise<LocalAudioPipeline> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  // High-pass filter rejects low rumble, HVAC, table bumps & far room reverberation
  const highPass = ctx.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.value = 140;
  highPass.Q.value = 0.7;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(highPass);
  highPass.connect(analyser);

  const timeDomain = new Float32Array(analyser.fftSize);
  const freqDomain = new Uint8Array(analyser.frequencyBinCount);
  const pitchHistory: number[] = [];

  let active = true;
  let rafId = 0;
  let lastEmit = 0;
  let speechBuffer: number[][] = [];
  let silenceFrames = 0;
  let rmsHistory: number[] = [];
  let noiseFloorRms = 0.011;
  let consecutiveFgFrames = 0;
  let lastForegroundAt = 0;

  const tick = (now: number) => {
    if (!active) return;

    analyser.getFloatTimeDomainData(timeDomain);
    analyser.getByteFrequencyData(freqDomain);

    let sumSq = 0;
    for (let i = 0; i < timeDomain.length; i++) {
      sumSq += timeDomain[i] * timeDomain[i];
    }
    const rms = Math.sqrt(sumSq / timeDomain.length);
    const volumeDb = rms > 0.0001 ? Math.max(-60, 20 * Math.log10(rms)) : -60;

    // Focus on primary human speech band (~300Hz - 3.4kHz) to reject low rumble & distant background chatter
    const binHz = ctx.sampleRate / analyser.fftSize;
    const minVocalBin = Math.max(1, Math.floor(300 / binHz));
    const maxVocalBin = Math.min(freqDomain.length - 1, Math.ceil(3400 / binHz));
    let vocalMag = 0;
    let totalMag = 0;
    for (let i = 0; i < freqDomain.length; i++) {
      totalMag += freqDomain[i];
      if (i >= minVocalBin && i <= maxVocalBin) {
        vocalMag += freqDomain[i];
      }
    }
    const vocalRatio = totalMag > 0 ? vocalMag / totalMag : 0;

    // Require clear close-range energy above adaptive ambient floor (rejects far voices across the room)
    const foregroundThreshold = Math.max(0.03, noiseFloorRms * 2.7);
    if (rms < foregroundThreshold * 0.8) {
      noiseFloorRms = Math.min(0.055, Math.max(0.008, noiseFloorRms * 0.96 + rms * 0.04));
    }

    const rawForeground = rms >= foregroundThreshold && vocalRatio >= 0.32;
    if (rawForeground) {
      consecutiveFgFrames += 1;
      if (consecutiveFgFrames >= 2) {
        lastForegroundAt = now;
      }
    } else {
      consecutiveFgFrames = 0;
    }
    const speaking = consecutiveFgFrames >= 2 || (lastForegroundAt > 0 && now - lastForegroundAt < 260);

    // Spectral centroid
    let weightedSum = 0;
    let magSum = totalMag;
    for (let i = 0; i < freqDomain.length; i++) {
      weightedSum += i * freqDomain[i];
    }
    const spectralCentroid =
      magSum > 0 ? Math.min(1, weightedSum / magSum / (freqDomain.length * 0.4)) : 0;

    // Track local voice command segments automatically when speaking
    if (speaking) {
      silenceFrames = 0;
      if (speechBuffer.length < 90) {
        speechBuffer.push(extractSpectralBands(freqDomain));
      }
    } else if (speechBuffer.length > 0) {
      silenceFrames++;
      if (silenceFrames > 18) {
        if (speechBuffer.length >= 8 && onAcousticPhrase) {
          onAcousticPhrase([...speechBuffer]);
        }
        speechBuffer = [];
        silenceFrames = 0;
      }
    }

    rmsHistory.push(rms);
    if (rmsHistory.length > 30) rmsHistory.shift();

    if (now - lastEmit > 110) {
      lastEmit = now;
      const pitchHz = speaking ? estimatePitchHz(timeDomain, ctx.sampleRate) : 0;
      if (pitchHz > 0) {
        pitchHistory.push(pitchHz);
        if (pitchHistory.length > 14) pitchHistory.shift();
      }

      let pitchVariance = 0;
      if (pitchHistory.length > 2) {
        const mean = pitchHistory.reduce((a, b) => a + b, 0) / pitchHistory.length;
        pitchVariance = Math.sqrt(
          pitchHistory.reduce((acc, p) => acc + Math.pow(p - mean, 2), 0) / pitchHistory.length
        );
      }

      // Estimate syllable modulation cadence
      let peaks = 0;
      for (let i = 1; i < rmsHistory.length - 1; i++) {
        if (rmsHistory[i] > rmsHistory[i - 1] && rmsHistory[i] > rmsHistory[i + 1] && rmsHistory[i] > 0.03) {
          peaks++;
        }
      }

      onProsody({
        volumeDb: Number(volumeDb.toFixed(1)),
        rms: Number(rms.toFixed(3)),
        pitchHz: Math.round(pitchHz),
        pitchVariance: Math.round(pitchVariance),
        spectralCentroid: Number(spectralCentroid.toFixed(2)),
        cadenceHz: Number((peaks * 1.4).toFixed(1)),
        speaking,
      });
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    stop: () => {
      active = false;
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((t) => t.stop());
      if (ctx.state !== 'closed') {
        void ctx.close();
      }
    },
    getWaveformSnapshot: () => {
      const snap = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(snap);
      return snap;
    },
    captureCommandFrames: (durationMs = 1500) =>
      new Promise((resolve) => {
        const frames: number[][] = [];
        const interval = window.setInterval(() => {
          const bins = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(bins);
          frames.push(extractSpectralBands(bins));
        }, 45);
        window.setTimeout(() => {
          window.clearInterval(interval);
          resolve(frames);
        }, durationMs);
      }),
  };
}

export interface SpeechRecognitionHandle {
  stop: () => void;
  mode: 'on_device' | 'browser_speech' | 'acoustic_only';
}

interface SpeechRecognitionCtor {
  new (): {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    processLocally?: boolean;
    onresult: ((ev: {
      resultIndex: number;
      results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
    }) => void) | null;
    onerror: ((ev: { error: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  };
}

export interface SpeechRecognitionOptions {
  isBlocked?: () => boolean;
  getLastForegroundAt?: () => number;
  silenceFlushMs?: number;
}

export function startSpeechRecognition(
  locale: string,
  preferOfflineOnly: boolean,
  onInterim: (text: string) => void,
  onFinal: (text: string) => void,
  onStatusError?: (reason: string) => void,
  options?: SpeechRecognitionOptions
): SpeechRecognitionHandle {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;

  if (!Ctor) {
    return {
      stop: () => {},
      mode: 'acoustic_only',
    };
  }

  const recognition = new Ctor();
  recognition.lang = locale;
  recognition.continuous = true;
  recognition.interimResults = true;

  let usingOnDevice = false;
  if (preferOfflineOnly && 'processLocally' in recognition) {
    recognition.processLocally = true;
    usingOnDevice = true;
  }

  let manuallyStopped = false;
  let lastInterim = '';
  let lastEmittedText = '';
  let lastEmittedAt = 0;
  let silenceFlushTimer: number | null = null;
  const silenceFlushMs = options?.silenceFlushMs ?? 1550;

  const clearFlushTimer = () => {
    if (silenceFlushTimer !== null) {
      window.clearTimeout(silenceFlushTimer);
      silenceFlushTimer = null;
    }
  };

  const hasRecentCloseVoice = (maxAgeMs: number): boolean => {
    if (!options?.getLastForegroundAt) return true;
    const lastAt = options.getLastForegroundAt();
    return lastAt > 0 && Date.now() - lastAt <= maxAgeMs;
  };

  const emitFinalOnce = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    if (options?.isBlocked?.()) {
      lastInterim = '';
      onInterim('');
      return;
    }
    const now = Date.now();
    if (clean === lastEmittedText && now - lastEmittedAt < 3000) {
      return;
    }
    lastEmittedText = clean;
    lastEmittedAt = now;
    lastInterim = '';
    onFinal(clean);
  };

  const scheduleFlush = (expectedInterim: string, delayMs: number) => {
    clearFlushTimer();
    silenceFlushTimer = window.setTimeout(() => {
      if (manuallyStopped || lastInterim !== expectedInterim) return;
      if (options?.isBlocked?.()) {
        lastInterim = '';
        onInterim('');
        return;
      }
      // If the close customer is still actively speaking right now, wait a little longer so we never cut them off
      if (options?.getLastForegroundAt) {
        const lastAt = options.getLastForegroundAt();
        if (lastAt > 0 && Date.now() - lastAt < 500) {
          scheduleFlush(expectedInterim, 700);
          return;
        }
        // Reject stale fragments that came from distant background chatter with no recent close voice
        if (!hasRecentCloseVoice(silenceFlushMs + 1400)) {
          lastInterim = '';
          onInterim('');
          return;
        }
      }
      const toFlush = lastInterim;
      try {
        recognition.stop();
      } catch {
        // Fallback if stop fails
      }
      window.setTimeout(() => {
        if (!manuallyStopped && lastInterim === toFlush && lastEmittedText !== toFlush) {
          emitFinalOnce(toFlush);
        }
      }, 240);
    }, delayMs);
  };

  recognition.onresult = (event) => {
    clearFlushTimer();
    // Ignore speaker echo & room voices while the AI receptionist is answering or finishing speech
    if (options?.isBlocked?.()) {
      lastInterim = '';
      onInterim('');
      return;
    }

    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0]?.transcript ?? '';
      if (result.isFinal) {
        if (transcript.trim() && hasRecentCloseVoice(2800)) {
          emitFinalOnce(transcript);
        }
      } else {
        interim += transcript;
      }
    }
    const cleanInterim = interim.trim();
    if (!cleanInterim) {
      lastInterim = '';
      onInterim('');
      return;
    }
    // Only keep & show interim words when accompanied by recent close customer voice
    if (!hasRecentCloseVoice(1800)) {
      lastInterim = '';
      onInterim('');
      return;
    }

    lastInterim = cleanInterim;
    onInterim(interim);

    // Wait a comfortable pause after the customer finishes speaking before finalizing the turn
    if (cleanInterim.split(/\s+/).length >= 2 && cleanInterim.length >= 6) {
      scheduleFlush(cleanInterim, silenceFlushMs);
    }
  };

  recognition.onerror = (ev) => {
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      onStatusError?.('Microphone speech permission blocked.');
    } else if (ev.error === 'network' && preferOfflineOnly) {
      onStatusError?.('Browser speech engine needs network; using local acoustic commands.');
    }
  };

  recognition.onend = () => {
    clearFlushTimer();
    if (!manuallyStopped) {
      if (
        !options?.isBlocked?.() &&
        lastInterim.length >= 6 &&
        lastInterim.split(/\s+/).length >= 2 &&
        hasRecentCloseVoice(2600)
      ) {
        emitFinalOnce(lastInterim);
      } else {
        lastInterim = '';
      }
      try {
        recognition.start();
      } catch {
        // Ignore restart collision
      }
    }
  };

  try {
    recognition.start();
  } catch {
    return { stop: () => {}, mode: 'acoustic_only' };
  }

  return {
    stop: () => {
      manuallyStopped = true;
      clearFlushTimer();
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors
      }
    },
    mode: usingOnDevice ? 'on_device' : preferOfflineOnly ? 'acoustic_only' : 'browser_speech',
  };
}

const FEMALE_VOICE_HINTS =
  /female|woman|girl|samantha|victoria|karen|tessa|fiona|moira|zira|hazel|susan|jenny|aria|sonia|libby|ava|emma|serena|claire|allison|kate|helen|julie|catherine|natasha|monica|paulina|amelie|audrey|alice|mei|kyoko|yuna|yelda|emel|filiz|defne|michelle|ana|clara|elizabeth|ashley|amber|flo|sandy|shelley|kathy|grandma|nicky|ellen|maisie|google us english/i;
const MALE_VOICE_HINTS =
  /\bmale\b|david|daniel|mark|alex|fred|aaron|guy|george|thomas|albert|james|arthur|oliver|ryan|christopher|rishi|jorge|diego|luca|tolga|ahmet|andrew|brian|eric|roger|steffan|liam|william|tony|jacob|brandon|davis|jason|steven|edward|frank|matthew|emre|kerem|eddy|reed|rocko|grandpa|ralph|bruce|junior/i;

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

const lockedAutoVoiceByKey = new Map<string, string>();

export function speakLocally(
  text: string,
  locale: string,
  expressiveness: number,
  onStart: () => void,
  onEnd: () => void,
  voiceGender: 'female' | 'male' = 'female',
  preferredLocalVoiceURI?: string,
  voicePresetId?: string
): void {
  if (typeof window.speechSynthesis === 'undefined') {
    onStart();
    globalThis.setTimeout(onEnd, Math.min(3500, Math.max(900, text.length * 45)));
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = locale;

  const voices = [...window.speechSynthesis.getVoices()].sort((a, b) =>
    a.voiceURI.localeCompare(b.voiceURI)
  );
  const langPrefix = locale.split('-')[0].toLowerCase();
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const exactLocale = langVoices.filter((v) => v.lang.toLowerCase() === locale.toLowerCase());

  const matchesRequestedGender = (v: SpeechSynthesisVoice) =>
    voiceGender === 'female'
      ? FEMALE_VOICE_HINTS.test(v.name) && !MALE_VOICE_HINTS.test(v.name)
      : MALE_VOICE_HINTS.test(v.name) && !FEMALE_VOICE_HINTS.test(v.name);

  let chosenVoice: SpeechSynthesisVoice | undefined;

  // 1. Exact admin-selected browser/device voice always wins
  if (preferredLocalVoiceURI && preferredLocalVoiceURI !== 'auto') {
    chosenVoice = voices.find((v) => v.voiceURI === preferredLocalVoiceURI);
  }

  // 2. Reuse locked voice for the exact same (gender, preset, language) so voice never flips mid-session
  const lockKey = `${voiceGender}:${(voicePresetId || 'default').toLowerCase()}:${langPrefix}`;
  if (!chosenVoice) {
    const lockedUri = lockedAutoVoiceByKey.get(lockKey);
    if (lockedUri) {
      chosenVoice = voices.find((v) => v.voiceURI === lockedUri);
    }
  }

  // 3. Deterministically pick matching-gender voice (same language first, then any locale before crossing gender)
  const explicitGenderMatches = [
    ...exactLocale.filter(matchesRequestedGender),
    ...langVoices.filter(
      (v) => matchesRequestedGender(v) && !exactLocale.some((ev) => ev.voiceURI === v.voiceURI)
    ),
  ];

  const fallbackGenderAllLocales =
    explicitGenderMatches.length > 0
      ? explicitGenderMatches
      : voices.filter(matchesRequestedGender);

  if (!chosenVoice && fallbackGenderAllLocales.length > 0) {
    let idx = 0;
    if (voicePresetId && fallbackGenderAllLocales.length > 1) {
      let hash = 0;
      for (let i = 0; i < voicePresetId.length; i++) {
        hash = (hash * 31 + voicePresetId.charCodeAt(i)) >>> 0;
      }
      idx = hash % fallbackGenderAllLocales.length;
    }
    chosenVoice = fallbackGenderAllLocales[idx];
  }

  const explicitGenderVoice = Boolean(
    chosenVoice && matchesRequestedGender(chosenVoice)
  );

  if (!chosenVoice) {
    const pool = langVoices.length > 0 ? langVoices : voices;
    chosenVoice =
      voiceGender === 'female'
        ? exactLocale.find((v) => !MALE_VOICE_HINTS.test(v.name)) ||
          pool.find((v) => !MALE_VOICE_HINTS.test(v.name)) ||
          voices.find((v) => !MALE_VOICE_HINTS.test(v.name))
        : exactLocale.find((v) => !FEMALE_VOICE_HINTS.test(v.name)) ||
          pool.find((v) => !FEMALE_VOICE_HINTS.test(v.name)) ||
          voices.find((v) => !FEMALE_VOICE_HINTS.test(v.name));
  }

  if (!chosenVoice && voices.length > 0) {
    chosenVoice = langVoices[0] || voices[0];
  }

  if (chosenVoice) {
    if (!preferredLocalVoiceURI || preferredLocalVoiceURI === 'auto') {
      lockedAutoVoiceByKey.set(lockKey, chosenVoice.voiceURI);
    }
    utterance.voice = chosenVoice;
    utterance.lang = chosenVoice.lang || locale;
  }

  const presetTuning: Record<string, { pitchOffset: number; rate: number }> = {
    kore: { pitchOffset: 0.0, rate: 0.97 },
    aoede: { pitchOffset: 0.08, rate: 1.01 },
    leda: { pitchOffset: -0.04, rate: 0.94 },
    zephyr: { pitchOffset: 0.06, rate: 1.03 },
    achernar: { pitchOffset: 0.1, rate: 0.95 },
    callirrhoe: { pitchOffset: 0.03, rate: 0.99 },
    despina: { pitchOffset: -0.02, rate: 0.96 },
    erinome: { pitchOffset: 0.05, rate: 1.0 },
    puck: { pitchOffset: 0.05, rate: 1.02 },
    charon: { pitchOffset: -0.05, rate: 0.95 },
    fenrir: { pitchOffset: -0.08, rate: 0.94 },
    orus: { pitchOffset: 0.0, rate: 0.99 },
  };
  const tune = voicePresetId ? presetTuning[voicePresetId.toLowerCase()] : undefined;

  const basePitch = explicitGenderVoice
    ? voiceGender === 'female'
      ? 1.08
      : 0.9
    : voiceGender === 'female'
      ? 1.24
      : 0.76;
  utterance.pitch = Math.min(
    1.45,
    Math.max(0.68, basePitch + (expressiveness / 100 - 0.5) * 0.1 + (tune?.pitchOffset ?? 0))
  );
  utterance.rate = tune?.rate ?? 0.98;

  utterance.onstart = onStart;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;

  window.speechSynthesis.speak(utterance);
}
