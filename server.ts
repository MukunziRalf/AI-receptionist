import 'dotenv/config';
import http from 'http';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import {
  Behavior,
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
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
  voiceGender?: 'female' | 'male';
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
        } else if (parsed.error.status === 'UNAVAILABLE' || status === 503) {
          code = 'HIGH_DEMAND';
          status = 503;
        }
      }
    } catch {
      // Keep raw message if not JSON
    }
  }

  if (status !== 429 && /429|RESOURCE_EXHAUSTED|quota exceeded/i.test(raw)) {
    status = 429;
    code = 'QUOTA_EXHAUSTED';
  } else if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    status = 503;
    code = 'HIGH_DEMAND';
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

      const languageNames: Record<string, string> = {
        en: 'English',
        es: 'Spanish (Español)',
        fr: 'French (Français)',
        de: 'German (Deutsch)',
        ja: 'Japanese (日本語)',
        zh: 'Mandarin Chinese (中文)',
        ko: 'Korean (한국어)',
        pt: 'Portuguese (Português)',
        it: 'Italian (Italiano)',
        tr: 'Turkish (Türkçe)',
        hi: 'Hindi (हिन्दी)',
        ar: 'Arabic (العربية)',
        sw: 'Swahili (Kiswahili)',
      };
      const targetLangLabel = languageNames[targetLanguage] || targetLanguage;
      const languageInstruction =
        targetLanguage === 'auto'
          ? 'Detect the language of the user message and reply fluently in that exact same language.'
          : `Reply fluently in ${targetLangLabel} (language code "${targetLanguage}"). Even if the user writes in another language, answer in ${targetLangLabel}.`;

      const lengthGuidance = receptionistContext?.enabled
        ? 'Give ONLY the necessary information the guest asked for in 1 to 2 short, direct sentences (under 30 words whenever possible). Omit filler, extra background, or unrequested details.'
        : personality.conciseness >= 75
          ? 'Give ONLY the necessary information in 1-2 short, direct sentences.'
          : personality.conciseness >= 40
            ? 'Keep your spoken reply concise and direct (1-2 sentences).'
            : 'Keep your spoken reply natural and clear (2-3 sentences).';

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
              ? `HOTEL HANDBOOK SUMMARY:\n${receptionistContext.fullHotelGuide.slice(0, 1400)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n\n')
        : '';

      const personaGenderLabel = body.voiceGender === 'male' ? 'male' : 'female';

      const systemInstruction = [
        receptionistContext?.enabled
          ? [
              `You are ${personality.companionName || 'Elena'}, a warm, quick-thinking ${personaGenderLabel} ${receptionistContext.receptionistTitle || 'hotel front-desk receptionist'} for ${receptionistContext.companyName}.`,
              `Match your conversational tone naturally to a ${personaGenderLabel} hospitality concierge.`,
              `Use the trained hotel knowledge base and room catalog below for all hotel-specific facts (exact room prices, hours, Wi-Fi, policies). Never invent fake hotel prices or hotel policies.`,
              `For general, everyday, travel, or practical customer questions not covered by the hotel guide, use practical common sense and helpful hospitality judgment to answer directly—do NOT robotically say "that is not in my guide" when common sense answers the question (e.g., taxis/rideshares, chargers/adapters, luggage help, local essentials, weather, wake-up calls, directions, math, or general questions). Only offer a human staff member when physical or account intervention is required (e.g., issuing a physical keycard, billing disputes, or room repairs).`,
              `HOTEL RESERVATION BOOKING PROTOCOL:`,
              `- You CAN directly book room reservations for guests!`,
              `- Only set reservationBooking.shouldBook = true when the guest wants to book AND you know: (1) guestName, (2) roomType (matched to one of the hotel rooms), (3) checkInDate (YYYY-MM-DD), and (4) checkOutDate (YYYY-MM-DD). If they say "for 2 nights starting tomorrow", compute exact YYYY-MM-DD dates from TODAY'S DATE.`,
              `- If any of those 4 booking details is missing, set reservationBooking.shouldBook = false, briefly mention matching room rates if helpful, and politely ask for the missing details so you can finalize their reservation.`,
              `- When reservationBooking.shouldBook = true, confirm the guest name, room type, dates, and nightly rate warmly in your reply.`,
            ].join('\n')
          : `You are ${personality.companionName || 'Elena'}, a warm, poised ${personaGenderLabel} AI hotel receptionist and guest concierge.`,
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
        `Choose a fitting robotExpression, movementCue, emotionTag (SMILE, WARM_NOD, LAUGH, EMPATHETIC, SURPRISED, or NEUTRAL), and expressionIntensity (0.2 to 1.0) matching your facial reaction.`,
        `Do not use markdown bullet lists, [TAG] prefixes inside reply text, or emojis so the reply sounds clean when spoken aloud.`,
      ]
        .filter(Boolean)
        .join('\n');

      const recentTurns = history
        .slice(-4)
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
            description: 'One of: SMILE, WARM_NOD, LAUGH, EMPATHETIC, SURPRISED, NEUTRAL',
          },
          expressionIntensity: {
            type: Type.NUMBER,
            description: 'Facial expression intensity from 0.2 (subtle) to 1.0 (expressive).',
          },
          detectedLanguage: {
            type: Type.STRING,
            description: 'ISO 639-1 two-letter language code of the reply (e.g. en, es, fr, de, tr, ja, zh, ko, pt, it, hi, ar, sw).',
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
          model: 'gemini-3.5-flash-lite',
          contents: promptContent,
          config: {
            systemInstruction,
            maxOutputTokens: 160,
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
      } catch (primaryErr: unknown) {
        const primaryInfo = extractApiErrorInfo(primaryErr);
        if (
          primaryInfo.status === 503 ||
          primaryInfo.code === 'HIGH_DEMAND' ||
          /high demand|unavailable|overloaded|503/i.test(primaryInfo.message)
        ) {
          console.warn(
            `gemini-3.5-flash-lite unavailable (${primaryInfo.status}); falling back to gemini-4-hydrogen.`
          );
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: promptContent,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              maxOutputTokens: 220,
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
      const selectedVoice =
        typeof voiceName === 'string' && voiceName.trim().length > 0
          ? voiceName.trim()
          : 'Kore';

      const requestTts = () =>
        ttsAi.models.generateContent({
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

      let response;
      try {
        response = await requestTts();
      } catch (firstErr: unknown) {
        const firstInfo = extractApiErrorInfo(firstErr);
        if (firstInfo.status === 503) {
          await new Promise((r) => setTimeout(r, 200));
          response = await requestTts();
        } else {
          throw firstErr;
        }
      }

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

  app.get('/api/live/voices', async (_req: Request, res: Response) => {
    try {
      const liveAi = getLiveAiClient();
      const { voices = [] } = await liveAi.voices.list({
        type: ['prebuilt'],
        language_code: ['en-US'],
        page_size: 80,
      });
      res.json({
        voices: voices.map((v) => ({
          id: v.id,
          display_name: v.display_name || v.id,
          gender: String(v.gender || 'unknown').toLowerCase(),
          description: v.description || '',
          accent: v.accent || '',
        })),
      });
    } catch {
      res.json({ voices: [] });
    }
  });

  app.post('/api/portrait/detect-landmarks', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'imageBase64 is required.' });
        return;
      }

      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;
      const safeMime =
        typeof mimeType === 'string' && mimeType.startsWith('image/')
          ? mimeType
          : 'image/png';

      const ai = getAiClient();
      const landmarkInput = [
        {
          type: 'image' as const,
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text' as const,
          text:
            'Locate the exact facial landmarks on this portrait using decimal numbers strictly between 0.0 and 1.0 (NOT 0-1000 or pixel values), where (0.0, 0.0) is top-left and (1.0, 1.0) is bottom-right. ' +
            'leftEye is the center of the iris/pupil on the viewer-left side (NOT the eyebrow or forehead). ' +
            'rightEye is the center of the iris/pupil on the viewer-right side. ' +
            'mouth is the center between the upper and lower lips. ' +
            'mouthWidth is the mouth width as a fraction of image width (0.07 to 0.18). ' +
            'eyeRadius is half the eye width as a fraction of image width (0.022 to 0.055). ' +
            'Example output: {"leftEye":{"x":0.42,"y":0.33},"rightEye":{"x":0.58,"y":0.33},"mouth":{"x":0.50,"y":0.46},"mouthWidth":0.13,"eyeRadius":0.04}.',
        },
      ];
      const landmarkFormat = {
        type: 'text' as const,
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            leftEye: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
              },
              required: ['x', 'y'],
            },
            rightEye: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
              },
              required: ['x', 'y'],
            },
            mouth: {
              type: 'object',
              properties: {
                x: { type: 'number' },
                y: { type: 'number' },
              },
              required: ['x', 'y'],
            },
            mouthWidth: { type: 'number' },
            eyeRadius: { type: 'number' },
          },
          required: ['leftEye', 'rightEye', 'mouth', 'mouthWidth', 'eyeRadius'],
        },
      };

      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: landmarkInput,
          store: false,
          response_format: landmarkFormat,
        });
      } catch (primaryErr: unknown) {
        const primaryInfo = extractApiErrorInfo(primaryErr);
        if (primaryInfo.status === 429 || primaryInfo.status === 503 || /503|429|demand|unavailable/i.test(primaryInfo.message)) {
          interaction = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: landmarkInput,
            store: false,
            response_format: landmarkFormat,
          });
        } else {
          throw primaryErr;
        }
      }

      const rawJson = (interaction.output_text ?? '').trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Landmark detection returned empty response.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        leftEye: { x: number; y: number };
        rightEye: { x: number; y: number };
        mouth: { x: number; y: number };
        mouthWidth: number;
        eyeRadius: number;
      };

      const clamp = (v: number, lo: number, hi: number) => {
        if (!Number.isFinite(v)) return (lo + hi) * 0.5;
        const scaled = v > 1.5 && v <= 1000 ? v / 1000 : v;
        return Math.max(lo, Math.min(hi, scaled));
      };

      res.json({
        landmarks: {
          leftEye: {
            x: clamp(parsed.leftEye?.x, 0.15, 0.85),
            y: clamp(parsed.leftEye?.y, 0.1, 0.8),
          },
          rightEye: {
            x: clamp(parsed.rightEye?.x, 0.15, 0.85),
            y: clamp(parsed.rightEye?.y, 0.1, 0.8),
          },
          mouth: {
            x: clamp(parsed.mouth?.x, 0.2, 0.8),
            y: clamp(parsed.mouth?.y, 0.2, 0.9),
          },
          mouthWidth: clamp(parsed.mouthWidth, 0.06, 0.25),
          eyeRadius: clamp(parsed.eyeRadius, 0.018, 0.065),
        },
      });
    } catch (error: unknown) {
      const info = extractApiErrorInfo(error);
      res.status(info.status).json({ error: info.message });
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
      voiceGender?: 'female' | 'male';
    }) => {
      if (isConnecting || liveSession || closed) return;
      isConnecting = true;
      try {
        const liveAi = getLiveAiClient();
        const name = setup.receptionistName || 'Elena';
        const company = setup.companyName || 'Aurora Grand Hotel';
        const title = setup.receptionistTitle || 'Hotel Receptionist & Concierge';
        const personaGender = setup.voiceGender === 'male' ? 'male' : 'female';
        const liveLangMap: Record<string, string> = {
          en: 'English',
          es: 'Spanish',
          fr: 'French',
          de: 'German',
          ja: 'Japanese',
          zh: 'Mandarin Chinese',
          ko: 'Korean',
          pt: 'Portuguese',
          it: 'Italian',
          tr: 'Turkish (Türkçe)',
          hi: 'Hindi',
          ar: 'Arabic',
          sw: 'Swahili',
        };
        const langHint =
          setup.targetLanguage && setup.targetLanguage !== 'auto'
            ? `Respond naturally in ${liveLangMap[setup.targetLanguage] || setup.targetLanguage} (code "${setup.targetLanguage}").`
            : 'Match the guest language automatically.';
        const roomsSummary = (setup.rooms || [])
          .map(
            (r) =>
              `- ${r.name}: $${r.ratePerNight}/night (max ${r.maxGuests} guests, ${r.beds}). ${r.amenities}`
          )
          .join('\n');

        const todayIso = new Date().toISOString().slice(0, 10);
        const systemInstruction = [
          `You are ${name}, a helpful, warm, poised ${personaGender} ${title} for ${company}.`,
          `TODAY'S DATE: ${todayIso}`,
          `Adapt your vocal delivery with natural emotional responsiveness—add warmth, soft laughter when appropriate, or gentle empathy matching the guest's tone.`,
          langHint,
          'Give ONLY the necessary information requested in 1-2 very short, direct sentences without extra filler.',
          'Always call set_expression whenever your emotional reaction changes—for example, call set_expression("smile", 0.9) or set_expression("warm_nod", 0.85) when welcoming or praising, set_expression("laugh", 0.95) when joking or delighted, set_expression("empathetic", 0.85) when the guest shares a concern, and set_expression("surprised", 0.8) when amazed.',
          'HOTEL RESERVATION BOOKING PROTOCOL: You CAN finalize room reservations! Once you have (1) guestName, (2) roomType matched to ROOM INVENTORY, (3) checkInDate (YYYY-MM-DD), and (4) checkOutDate (YYYY-MM-DD), immediately call book_reservation to finalize the booking and confirm it to the guest.',
          'Use the hotel room inventory and guide below for hotel-specific prices, hours, and policies. For everyday or practical questions not in the guide, answer helpfully using practical hospitality common sense instead of saying you do not know.',
          roomsSummary ? `ROOM INVENTORY:\n${roomsSummary}` : '',
          setup.hotelGuide ? `HOTEL GUIDE:\n${setup.hotelGuide.slice(0, 2200)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const chosenVoice =
          typeof setup.voiceName === 'string' && setup.voiceName.trim().length > 0
            ? setup.voiceName.trim()
            : personaGender === 'male'
              ? 'Puck'
              : 'Kore';

        const setExpressionTool: FunctionDeclaration = {
          name: 'set_expression',
          description:
            'Triggers a natural facial expression on the 3D receptionist avatar (smile, warm_nod, laugh, empathetic, surprised, neutral).',
          behavior: Behavior.NON_BLOCKING,
          parameters: {
            type: Type.OBJECT,
            properties: {
              emotion: {
                type: Type.STRING,
                description: 'One of: smile, warm_nod, laugh, empathetic, surprised, neutral',
              },
              intensity: {
                type: Type.NUMBER,
                description: 'Expression intensity from 0.2 (subtle) to 1.0 (expressive).',
              },
            },
            required: ['emotion'],
          },
        };

        const bookReservationTool: FunctionDeclaration = {
          name: 'book_reservation',
          description:
            'Finalizes a confirmed hotel room reservation once guestName, roomType, checkInDate, and checkOutDate are all known.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              guestName: { type: Type.STRING, description: 'Full name of the guest' },
              roomType: { type: Type.STRING, description: 'Matched room name from ROOM INVENTORY' },
              checkInDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
              checkOutDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
              guests: { type: Type.INTEGER, description: 'Number of guests (default 2)' },
              specialRequests: { type: Type.STRING, description: 'Any special guest notes' },
            },
            required: ['guestName', 'roomType', 'checkInDate', 'checkOutDate'],
          },
        };

        liveSession = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } },
            },
            tools: [{ functionDeclarations: [setExpressionTool, bookReservationTool] }],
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
              for (const call of message.toolCall?.functionCalls ?? []) {
                if (call.name === 'set_expression') {
                  const args = (call.args || {}) as {
                    emotion?: string;
                    intensity?: number;
                  };
                  const emotion = String(args.emotion || 'smile').toLowerCase();
                  const parsedIntensity = Number(args.intensity ?? 0.85);
                  const intensity = Number.isFinite(parsedIntensity)
                    ? Math.max(0.2, Math.min(1, parsedIntensity))
                    : 0.85;

                  sendSafe({ type: 'expression', emotion, intensity });
                  liveSession?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { applied: true, emotion, intensity },
                      },
                    ],
                  });
                } else if (call.name === 'book_reservation') {
                  const args = (call.args || {}) as {
                    guestName?: string;
                    roomType?: string;
                    checkInDate?: string;
                    checkOutDate?: string;
                    guests?: number;
                    specialRequests?: string;
                  };
                  const guestName = String(args.guestName || '').trim();
                  const roomType = String(args.roomType || '').trim();
                  const checkInDate = String(args.checkInDate || '').trim();
                  const checkOutDate = String(args.checkOutDate || '').trim();
                  const guests = Number(args.guests) > 0 ? Number(args.guests) : 2;
                  const specialRequests = args.specialRequests ? String(args.specialRequests).trim() : undefined;

                  if (guestName && roomType && checkInDate && checkOutDate) {
                    sendSafe({
                      type: 'reservation',
                      booking: {
                        shouldBook: true,
                        guestName,
                        roomType,
                        checkInDate,
                        checkOutDate,
                        guests,
                        specialRequests,
                      },
                    });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            finalized: true,
                            guestName,
                            roomType,
                            checkInDate,
                            checkOutDate,
                          },
                        },
                      ],
                    });
                  } else {
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: { finalized: false, missingDetails: true },
                        },
                      ],
                    });
                  }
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
    console.log(`AI Receptionist server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
