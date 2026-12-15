import 'dotenv/config';
import http from 'http';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type LiveServerMessage,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client with required telemetry header
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Dedicated v1beta client for Gemini 3.8 TTS
function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Module-scope v1beta client for Gemini Live API (BidiGenerateContent)
let cachedLiveAi: GoogleGenAI | null = null;
function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

interface ChatRequestBody {
  message: string;
  targetLanguage: string;
  personality: {
    companionName: string;
    presetId?: string;
    warmth: number;
    curiosity: number;
    humor: number;
    expressiveness: number;
    conciseness: number;
    customDirective?: string;
  };
  currentLocalEmotion?: {
    emotion: string;
    valence: number;
    arousal: number;
    note?: string;
  };
  history?: Array<{ role: 'user' | 'companion'; text: string }>;
  receptionistContext?: {
    enabled: boolean;
    companyName: string;
    receptionistTitle: string;
    todayDate?: string;
    hotelRooms?: Array<{
      name: string;
      ratePerNight: number;
      maxGuests: number;
      beds: string;
      amenities: string;
    }>;
    fullHotelGuide?: string;
    retrievedChunks: Array<{ title: string; content: string; score: number }>;
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/python-bundle', (_req: Request, res: Response) => {
    const baseDir = path.resolve(process.cwd(), 'python_backend');
    const relFiles = [
      'main.py',
      'a2f_client.py',
      'rag_hotel.py',
      'proto/audio2face.proto',
      'requirements.txt',
      '.env.example',
      'Dockerfile',
      'README.md',
    ];
    const files: Array<{ path: string; content: string }> = [];
    for (const rel of relFiles) {
      const fullPath = path.join(baseDir, rel);
      if (fs.existsSync(fullPath)) {
        files.push({
          path: `python_backend/${rel}`,
          content: fs.readFileSync(fullPath, 'utf-8'),
        });
      }
    }
    res.json({ files });
  });

function extractApiErrorInfo(error: unknown): { status: number; message: string; code?: string } {
  const raw = error instanceof Error ? error.message : String(error || 'Unknown AI error');
  let status = 500;
  let message = raw;
  let code: string | undefined;

  // @google/genai often throws JSON-formatted error messages
  const jsonStart = raw.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') status = parsed.error.code;
        if (parsed.error.message) message = parsed.error.message;
        if (parsed.error.status === 'RESOURCE_EXHAUSTED' || status === 429) {
          code = 'QUOTA_EXHAUSTED';
          status = 429;
        }
      }
    } catch {
      // Keep raw message if not JSON
    }
  }

  if (status !== 429 && /429|RESOURCE_EXHAUSTED|quota exceeded/i.test(raw)) {
    status = 429;
    code = 'QUOTA_EXHAUSTED';
  } else if (/PERMISSION_DENIED|API_KEY_INVALID|403/.test(raw)) {
    status = 403;
    code = 'API_KEY_ERROR';
  }

  return { status, message, code };
}

  app.post('/api/rag/embed', async (req: Request, res: Response) => {
    try {
      const { texts } = req.body as { texts?: string[] };
      if (!Array.isArray(texts) || texts.length === 0) {
        res.status(400).json({ error: 'An array of text strings is required.' });
        return;
      }

      const ai = getAiClient();
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: texts.slice(0, 32),
      });

      const embeddings = (result.embeddings ?? []).map((e) => e.values ?? []);
      res.json({ embeddings });
    } catch (error: unknown) {
      const info = extractApiErrorInfo(error);
      console.error('RAG embed error:', info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  app.post('/api/companion/chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as ChatRequestBody;
      if (!body?.message || typeof body.message !== 'string') {
        res.status(400).json({ error: 'A message string is required.' });
        return;
      }

      const ai = getAiClient();
      const {
        personality,
        targetLanguage,
        currentLocalEmotion,
        history = [],
        receptionistContext,
      } = body;

      const languageInstruction =
        targetLanguage === 'auto'
          ? 'Detect the language of the user message and reply fluently in that exact same language.'
          : `Reply fluently in the target language (${targetLanguage}). Even if the user writes in another language, answer in ${targetLanguage}.`;

      const lengthGuidance = receptionistContext?.enabled
        ? 'Keep your spoken receptionist response clear, polite, and concise (2-3 sentences).'
        : personality.conciseness >= 75
          ? 'Keep your spoken reply crisp and concise (1-3 sentences).'
          : personality.conciseness >= 40
            ? 'Keep your spoken reply natural and conversational (2-4 sentences).'
            : 'Feel free to give a rich, thoughtful, detailed reply (3-6 sentences).';

      const roomCatalogBlock =
        receptionistContext?.hotelRooms && receptionistContext.hotelRooms.length > 0
          ? [
              'AVAILABLE ROOM INVENTORY & RATES:',
              ...receptionistContext.hotelRooms.map(
                (r) =>
                  `- ${r.name}: $${r.ratePerNight}/night (Max ${r.maxGuests} guests, ${r.beds}). Perks: ${r.amenities}`
              ),
            ].join('\n')
          : '';

      const ragBlock = receptionistContext?.enabled
        ? [
            `TODAY'S DATE: ${receptionistContext.todayDate || new Date().toISOString().slice(0, 10)}`,
            roomCatalogBlock,
            `TRAINED HOTEL / COMPANY KNOWLEDGE (${receptionistContext.companyName}):`,
            receptionistContext.retrievedChunks.length > 0
              ? receptionistContext.retrievedChunks
                  .map((c, idx) => `[Matched Section ${idx + 1}: ${c.title}]\n${c.content}`)
                  .join('\n\n')
              : 'No matching sections retrieved.',
            receptionistContext.fullHotelGuide
              ? `COMPLETE HOTEL HANDBOOK REFERENCE:\n${receptionistContext.fullHotelGuide.slice(0, 4500)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n\n')
        : '';

      const systemInstruction = [
        receptionistContext?.enabled
          ? [
              `You are ${personality.companionName || 'Elena'}, the warm, attentive ${receptionistContext.receptionistTitle || 'hotel front-desk receptionist'} for ${receptionistContext.companyName}.`,
              `Answer guest questions accurately using ONLY the trained hotel knowledge base and room catalog provided below. Never invent room prices, amenities, or policies not present in the context.`,
              `If a guest asks something outside the trained hotel knowledge, politely apologize and offer to connect them with a human front-desk staff member.`,
              `HOTEL RESERVATION BOOKING PROTOCOL:`,
              `- You CAN directly book room reservations for guests!`,
              `- Only set reservationBooking.shouldBook = true when the guest wants to book AND you know: (1) guestName, (2) roomType (matched to one of the hotel rooms), (3) checkInDate (YYYY-MM-DD), and (4) checkOutDate (YYYY-MM-DD). If they say "for 2 nights starting tomorrow", compute exact YYYY-MM-DD dates from TODAY'S DATE.`,
              `- If any of those 4 booking details is missing, set reservationBooking.shouldBook = false, briefly mention matching room rates if helpful, and politely ask for the missing details so you can finalize their reservation.`,
              `- When reservationBooking.shouldBook = true, confirm the guest name, room type, dates, and nightly rate warmly in your reply.`,
            ].join('\n')
          : `You are ${personality.companionName || 'Elena'}, a warm, poised, emotionally intelligent AI hotel receptionist and guest concierge.`,
        languageInstruction,
        lengthGuidance,
        `Personality calibration (0-100 scale):`,
        `- Warmth & Empathy: ${personality.warmth}/100`,
        `- Curiosity & Inquiry: ${personality.curiosity}/100`,
        `- Wit & Humor: ${personality.humor}/100`,
        `- Expressiveness: ${personality.expressiveness}/100`,
        personality.customDirective?.trim()
          ? `Custom behavioral directive: ${personality.customDirective.trim()}`
          : '',
        currentLocalEmotion
          ? `Live vocal/text emotion sensor reads guest state as "${currentLocalEmotion.emotion}" (valence ${currentLocalEmotion.valence.toFixed(2)}, arousal ${currentLocalEmotion.arousal.toFixed(2)}). Adapt your tone empathetically.`
          : '',
        ragBlock,
        `Choose a fitting robotExpression, movementCue, and emotionTag (SMILE, EMPATHETIC, SURPRISED, or NEUTRAL) matching your facial reaction.`,
        `Do not use markdown bullet lists, [TAG] prefixes inside reply text, or emojis so the reply sounds clean when spoken aloud.`,
      ]
        .filter(Boolean)
        .join('\n');

      const recentTurns = history
        .slice(-10)
        .map((turn) => `${turn.role === 'user' ? 'Guest' : personality.companionName}: ${turn.text}`)
        .join('\n');

      const promptContent = recentTurns
        ? `Recent front-desk conversation:\n${recentTurns}\n\nGuest: ${body.message}`
        : `Guest: ${body.message}`;

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Natural spoken receptionist response without bracket tags or markdown.',
          },
          emotionTag: {
            type: Type.STRING,
            description: 'One of: SMILE, EMPATHETIC, SURPRISED, NEUTRAL',
          },
          detectedLanguage: {
            type: Type.STRING,
            description: 'ISO 639-1 two-letter language code of the reply (e.g. en, es, fr, de, ja, zh, ko, pt, it, hi, ar, sw).',
          },
          robotExpression: {
            type: Type.STRING,
            description: 'One of: neutral, happy, curious, empathetic, thoughtful, excited, playful, calm',
          },
          movementCue: {
            type: Type.STRING,
            description: 'One of: idle, nod, tilt_left, tilt_right, lean_in, bounce, sway, pulse',
          },
          userEmotion: {
            type: Type.STRING,
            description: 'Detected guest emotion. One of: joy, curiosity, calm, stress, sadness, frustration, excitement, neutral',
          },
          emotionValence: {
            type: Type.NUMBER,
            description: 'Emotional valence from -1.0 (negative) to 1.0 (positive).',
          },
          emotionArousal: {
            type: Type.NUMBER,
            description: 'Emotional arousal/energy from 0.0 (calm/low) to 1.0 (activated/high).',
          },
          emotionNote: {
            type: Type.STRING,
            description: 'Brief 5-10 word plain-language summary of the detected guest emotion.',
          },
          reservationBooking: {
            type: Type.OBJECT,
            description: 'Populate when guest requests or confirms a hotel room reservation.',
            properties: {
              shouldBook: {
                type: Type.BOOLEAN,
                description: 'True ONLY when guestName, roomType, checkInDate, and checkOutDate are all known.',
              },
              guestName: { type: Type.STRING },
              roomType: { type: Type.STRING },
              checkInDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
              checkOutDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
              guests: { type: Type.INTEGER },
              specialRequests: { type: Type.STRING },
            },
            required: ['shouldBook'],
          },
        },
        required: [
          'reply',
          'emotionTag',
          'detectedLanguage',
          'robotExpression',
          'movementCue',
          'userEmotion',
          'emotionValence',
          'emotionArousal',
          'emotionNote',
        ],
      };

      let response;
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptContent,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
      } catch (primaryErr: unknown) {
        const primaryInfo = extractApiErrorInfo(primaryErr);
        if (primaryInfo.status === 429) {
          console.warn('gemini-4-hydrogen quota reached; falling back to gemini-3.5-flash-lite.');
          response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: promptContent,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
        } else {
          throw primaryErr;
        }
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty response returned by AI model.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (error: unknown) {
      const info = extractApiErrorInfo(error);
      console.error('Chat API error:', info.message);
      if (info.status === 429) {
        res.status(429).json({
          code: 'QUOTA_EXHAUSTED',
          error:
            'Daily free-tier Gemini AI request quota was exceeded. Switch to Offline Local Mode to keep chatting and booking with your trained hotel data, or attach a billing-enabled API key in Settings > Secrets.',
        });
        return;
      }
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  app.post('/api/companion/tts', async (req: Request, res: Response) => {
    try {
      const { text, style, voiceName } = req.body as {
        text?: string;
        style?: string;
        voiceName?: string;
      };

      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const ttsAi = getTtsClient();
      const selectedVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(voiceName ?? '')
        ? voiceName!
        : 'Kore';

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: style || 'Warm, poised, friendly hotel concierge voice',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: selectedVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio data returned by TTS model.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (error: unknown) {
      const info = extractApiErrorInfo(error);
      console.error('TTS API error:', info.message);
      res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  const liveWss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/api/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    }
  });

  liveWss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isConnecting = false;
    let closed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const initSession = async (setup: {
      companyName?: string;
      receptionistName?: string;
      receptionistTitle?: string;
      targetLanguage?: string;
      hotelGuide?: string;
      rooms?: Array<{
        name: string;
        ratePerNight: number;
        maxGuests: number;
        beds: string;
        amenities: string;
      }>;
      voiceName?: string;
    }) => {
      if (isConnecting || liveSession || closed) return;
      isConnecting = true;
      try {
        const liveAi = getLiveAiClient();
        const name = setup.receptionistName || 'Elena';
        const company = setup.companyName || 'Aurora Grand Hotel';
        const title = setup.receptionistTitle || 'Hotel Receptionist & Concierge';
        const langHint =
          setup.targetLanguage && setup.targetLanguage !== 'auto'
            ? `Respond naturally in language code "${setup.targetLanguage}".`
            : 'Match the guest language automatically.';
        const roomsSummary = (setup.rooms || [])
          .map(
            (r) =>
              `- ${r.name}: $${r.ratePerNight}/night (max ${r.maxGuests} guests, ${r.beds}). ${r.amenities}`
          )
          .join('\n');

        const systemInstruction = [
          `You are ${name}, the warm, poised ${title} for ${company}.`,
          langHint,
          'Speak naturally in short, friendly concierge sentences (1-3 sentences per turn).',
          'Use ONLY the hotel room inventory and guide provided below when answering factual questions. If unsure, offer to connect the guest with a human team member.',
          roomsSummary ? `ROOM INVENTORY:\n${roomsSummary}` : '',
          setup.hotelGuide ? `HOTEL GUIDE:\n${setup.hotelGuide.slice(0, 3500)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const chosenVoice = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'].includes(
          setup.voiceName || ''
        )
          ? setup.voiceName!
          : 'Kore';

        liveSession = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ type: 'inputTranscript', text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ type: 'outputTranscript', text: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ type: 'audio', audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendSafe({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                sendSafe({ type: 'turnComplete' });
              }
            },
            onerror: (err: unknown) => {
              const info = extractApiErrorInfo(err);
              sendSafe({ type: 'error', error: info.message, code: info.code });
            },
            onclose: () => {
              sendSafe({ type: 'closed' });
            },
          },
        });
      } catch (err: unknown) {
        const info = extractApiErrorInfo(err);
        sendSafe({ type: 'error', error: info.message, code: info.code });
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          setup?: Record<string, unknown>;
          audio?: string;
          text?: string;
        };
        if (msg.type === 'setup') {
          void initSession((msg.setup || {}) as Parameters<typeof initSession>[0]);
        } else if (msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Lumen Hotel Receptionist server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
