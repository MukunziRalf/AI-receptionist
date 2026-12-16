import type {
  EmotionReading,
  HotelRoomType,
  MovementCue,
  PersonalityTraits,
  RobotExpression,
  UserEmotion,
} from '../types/companion';
import {
  analyzeTextEmotionLocal,
  detectLanguageHeuristic,
  mapEmotionToRobotReaction,
} from './emotionAnalyzer';

export interface LocalBookingDraft {
  shouldBook: boolean;
  guestName?: string;
  roomType?: string;
  checkInDate?: string;
  checkOutDate?: string;
  guests?: number;
  specialRequests?: string;
}

export interface LocalBrainResponse {
  reply: string;
  detectedLanguage: string;
  robotExpression: RobotExpression;
  movementCue: MovementCue;
  userEmotion: UserEmotion;
  emotionValence: number;
  emotionArousal: number;
  emotionNote: string;
  emotionTag?: 'SMILE' | 'EMPATHETIC' | 'SURPRISED' | 'NEUTRAL';
  reservationBooking?: LocalBookingDraft;
}

const MULTILINGUAL_RESPONSES: Record<
  string,
  {
    greet: string;
    time: (t: string) => string;
    date: (d: string) => string;
    math: (expr: string, val: string) => string;
    stressed: string;
    sad: string;
    happy: string;
    joke: string;
    status: (name: string) => string;
    fallback: (name: string) => string;
  }
> = {
  en: {
    greet: 'Welcome! I am listening privately on your device. How may I assist you today?',
    time: (t) => `The local time is ${t}.`,
    date: (d) => `Today is ${d}.`,
    math: (expr, val) => `Calculated locally: ${expr} equals ${val}.`,
    stressed: 'I sense some tension in your tone. Take a moment, and let me know how I can help make things easier.',
    sad: 'I am right here with you. Everything stays private between us, and we can take things one step at a time.',
    happy: 'Your positive energy is wonderful! How can I brighten your stay today?',
    joke: 'Why did the suitcase go to school? Because it wanted to be well-traveled.',
    status: (name) => `${name} is running 100% locally in offline privacy mode. Voice and guest records stay strictly on your device.`,
    fallback: (name) => `I processed your request locally with ${name}. Ask me about hotel rooms, amenities, reservations, or use the Knowledge tab to train me on new details.`,
  },
  es: {
    greet: '¡Bienvenido! Estoy escuchando de forma privada en tu dispositivo. ¿Cómo puedo ayudarte hoy?',
    time: (t) => `La hora local es ${t}.`,
    date: (d) => `Hoy es ${d}.`,
    math: (expr, val) => `Calculado localmente: ${expr} es igual a ${val}.`,
    stressed: 'Noto algo de tensión. Respiremos juntos despacio y dime cómo puedo ayudarte.',
    sad: 'Estoy aquí contigo. Todo permanece privado en tu dispositivo.',
    happy: '¡Qué alegría escucharte tan bien! ¿En qué te ayudo hoy?',
    joke: '¿Qué le dice una maleta a otra? ¡Nos vemos en el próximo vuelo!',
    status: (name) => `${name} funciona 100% sin conexión. Tu voz y datos permanecen localmente.`,
    fallback: (name) => `He procesado tu mensaje localmente en ${name}. Puedes preguntarme sobre el hotel o reservar una habitación.`,
  },
  fr: {
    greet: 'Bienvenue ! Je traite tout localement sur votre appareil. Comment puis-je vous aider ?',
    time: (t) => `L'heure locale est ${t}.`,
    date: (d) => `Nous sommes le ${d}.`,
    math: (expr, val) => `Calcul local effectué : ${expr} égale ${val}.`,
    stressed: 'Je perçois une légère tension. Prenons une respiration calme ensemble et voyons comment je peux vous aider.',
    sad: 'Je suis là pour vous aider. Tout reste strictement privé sur votre appareil.',
    happy: 'Votre bonne humeur fait plaisir à voir ! Comment puis-je vous accompagner aujourd’hui ?',
    joke: 'Pourquoi l’hôtelier adore-t-il les clés ? Parce qu’elles ouvrent toutes les bonnes journées !',
    status: (name) => `${name} fonctionne entièrement hors ligne sur votre appareil.`,
    fallback: (name) => `Message traité localement par ${name}. Demandez-moi des informations sur l’hôtel ou une réservation.`,
  },
  de: {
    greet: 'Herzlich willkommen! Alles läuft privat und lokal auf Ihrem Gerät. Wie kann ich Ihnen helfen?',
    time: (t) => `Die lokale Uhrzeit ist ${t}.`,
    date: (d) => `Heute ist ${d}.`,
    math: (expr, val) => `Lokal berechnet: ${expr} ergibt ${val}.`,
    stressed: 'Ich spüre etwas Anspannung. Lassen Sie uns kurz durchatmen und schauen, wie ich helfen kann.',
    sad: 'Ich bin gerne für Sie da. Alles bleibt privat auf Ihrem Gerät.',
    happy: 'Ihre positive Energie ist wunderbar! Wie kann ich Ihren Aufenthalt verschönern?',
    joke: 'Warum reist ein Koffer so gern? Weil er immer Neues entdeckt!',
    status: (name) => `${name} läuft zu 100 Prozent lokal ohne Cloud-Übertragung.`,
    fallback: (name) => `Lokal mit ${name} verarbeitet. Fragen Sie mich gerne zu Zimmern, Preisen oder Reservierungen.`,
  },
  ja: {
    greet: 'ようこそ！デバイス上で完全にオフライン動作しています。本日はどのようなご用件でしょうか？',
    time: (t) => `現在の時刻は ${t} です。`,
    date: (d) => `本日は ${d} です。`,
    math: (expr, val) => `ローカル計算結果: ${expr} = ${val} です。`,
    stressed: '少しお急ぎのご様子ですね。深呼吸して、お手伝いできることをお聞かせください。',
    sad: 'いつでもサポートいたします。会話はすべてこのデバイス内に安全に保たれます。',
    happy: 'とても明るいお声ですね！ご滞在について何でもお尋ねください。',
    joke: 'ホテルの鍵が一番好きな時間は？チェックインの瞬間です！',
    status: (name) => `${name}は100%オフラインで動作中です。`,
    fallback: (name) => `${name}がローカルで応答しました。ホテルの設備やご予約についてお尋ねください。`,
  },
  zh: {
    greet: '欢迎光临！我正在您的设备上完全离线运行。请问今天有什么可以帮您？',
    time: (t) => `当前本地时间是 ${t}。`,
    date: (d) => `今天是 ${d}。`,
    math: (expr, val) => `本地计算结果：${expr} 等于 ${val}。`,
    stressed: '我感受到您有些紧张。请放松，告诉我需要什么帮助。',
    sad: '我在这里随时协助您。所有信息都只保存在本地设备上。',
    happy: '很高兴看到您心情愉快！请问需要为您办理什么业务？',
    joke: '为什么旅行箱总是很开心？因为它每天都能看到新风景！',
    status: (name) => `${name} 目前处于纯本地离线模式。`,
    fallback: (name) => `${name} 已在本地处理您的请求。您可以咨询酒店信息或预订客房。`,
  },
  tr: {
    greet: 'Hoş geldiniz! Cihazınızda tamamen çevrimdışı ve gizli olarak dinliyorum. Bugün size nasıl yardımcı olabilirim?',
    time: (t) => `Yerel saat şu anda ${t}.`,
    date: (d) => `Bugün ${d}.`,
    math: (expr, val) => `Yerel hesaplama: ${expr} = ${val}.`,
    stressed: 'Sesinizde veya mesajınızda biraz gerginlik hissediyorum. Rahatlayın, işinizi kolaylaştırmak için nasıl yardımcı olabileceğimi söyleyin.',
    sad: 'Yanınızdayım. Tüm görüşmelerimiz cihazınızda gizli kalır; adım adım birlikte çözelim.',
    happy: 'Pozitif enerjiniz harika! Konaklamanızı bugün nasıl daha keyifli hale getirebilirim?',
    joke: 'Bavul neden erken kalkmış? Çünkü uçağı kaçırmak istememiş!',
    status: (name) => `${name} şu anda %100 yerel çevrimdışı gizlilik modunda çalışıyor. Sesiniz ve misafir bilgileriniz cihazınızda kalır.`,
    fallback: (name) => `İsteğinizi ${name} ile yerel olarak işledim. Bana otel odaları, olanaklar veya rezervasyon hakkında sorular sorabilirsiniz.`,
  },
};

function safeEvaluateMath(input: string): string | null {
  const match = input.match(/(-?\d+(?:\.\d+)?)\s*([+\-*/x×÷])\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const a = parseFloat(match[1]);
  const op = match[2];
  const b = parseFloat(match[3]);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  let result = 0;
  if (op === '+') result = a + b;
  else if (op === '-') result = a - b;
  else if (op === '*' || op === 'x' || op === '×') result = a * b;
  else if (op === '/' || op === '÷') {
    if (b === 0) return 'undefined (division by zero)';
    result = a / b;
  }
  return Number.isInteger(result) ? String(result) : result.toFixed(4).replace(/\.?0+$/, '');
}

export function generateLocalOfflineReply(
  message: string,
  targetLanguage: string,
  personality: PersonalityTraits,
  localEmotion: EmotionReading
): LocalBrainResponse {
  const detectedLang =
    targetLanguage === 'auto' ? detectLanguageHeuristic(message) : targetLanguage;
  const pack = MULTILINGUAL_RESPONSES[detectedLang] || MULTILINGUAL_RESPONSES.en;

  const lower = message.toLowerCase();
  const reaction = mapEmotionToRobotReaction(localEmotion.emotion);
  let reply = '';
  let expression: RobotExpression = reaction.expression;
  let movement: MovementCue = reaction.movement;

  const mathMatch = message.match(/(-?\d+(?:\.\d+)?)\s*([+\-*/x×÷])\s*(-?\d+(?:\.\d+)?)/);

  if (/\b(hello|hi|hey|hola|bonjour|hallo|ciao|jambo|merhaba|selam|günaydın)\b/.test(lower) || /[こんにちは你好]/.test(message)) {
    reply = pack.greet;
    expression = 'happy';
    movement = 'nod';
  } else if (mathMatch) {
    const val = safeEvaluateMath(message);
    reply = val ? pack.math(mathMatch[0], val) : pack.fallback(personality.companionName);
    expression = 'thoughtful';
    movement = 'tilt_left';
  } else if (/\b(time|hora|heure|uhr|時刻|时间|saat)\b/.test(lower) || /今何時|几点/.test(message)) {
    const t = new Date().toLocaleTimeString(detectedLang, { hour: '2-digit', minute: '2-digit' });
    reply = pack.time(t);
    expression = 'curious';
    movement = 'nod';
  } else if (/\b(date|day|fecha|jour|datum|日付|日期|tarih|gün)\b/.test(lower)) {
    const d = new Date().toLocaleDateString(detectedLang, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    reply = pack.date(d);
    expression = 'calm';
    movement = 'nod';
  } else if (/\b(joke|funny|chiste|blague|witz|笑话|şaka|fıkra)\b/.test(lower) || /冗談/.test(message)) {
    reply = pack.joke;
    expression = 'playful';
    movement = 'bounce';
  } else if (/\b(status|privacy|offline|local|estado|privacidad|durum|gizlilik)\b/.test(lower)) {
    reply = pack.status(personality.companionName);
    expression = 'calm';
    movement = 'pulse';
  } else if (localEmotion.emotion === 'stress' || localEmotion.emotion === 'frustration') {
    reply = pack.stressed;
    expression = 'empathetic';
    movement = 'lean_in';
  } else if (localEmotion.emotion === 'sadness') {
    reply = pack.sad;
    expression = 'empathetic';
    movement = 'sway';
  } else if (localEmotion.emotion === 'joy' || localEmotion.emotion === 'excitement') {
    reply = pack.happy;
    expression = 'happy';
    movement = 'bounce';
  } else {
    reply = pack.fallback(personality.companionName);
    expression = personality.curiosity > 70 ? 'curious' : 'thoughtful';
    movement = 'tilt_right';
  }

  // Subtly adapt tone to personality humor/warmth
  if (personality.humor >= 80 && expression === 'happy') {
    reply += detectedLang === 'en' ? ' All circuits are buzzing happily!' : '';
  }

  const finalEmotion = analyzeTextEmotionLocal(message);

  return {
    reply,
    detectedLanguage: detectedLang,
    robotExpression: expression,
    movementCue: movement,
    userEmotion: finalEmotion.emotion,
    emotionValence: finalEmotion.valence,
    emotionArousal: finalEmotion.arousal,
    emotionNote: finalEmotion.note,
  };
}

function addDaysIso(baseDate: Date, days: number): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function extractLocalDates(combinedText: string): { checkInDate?: string; checkOutDate?: string } {
  const isoDates = combinedText.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  if (isoDates.length >= 2) {
    return { checkInDate: isoDates[0], checkOutDate: isoDates[1] };
  }

  const now = new Date();
  const currentYear = now.getFullYear();
  const months: Record<string, number> = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
    apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9,
    nov: 10, november: 10, dec: 11, december: 11,
  };

  const parsedDates: string[] = [...isoDates];
  const monthRegex = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/gi;
  for (const match of combinedText.matchAll(monthRegex)) {
    const mIdx = months[match[1].toLowerCase()];
    const day = Number(match[2]);
    const year = match[3] ? Number(match[3]) : currentYear;
    if (mIdx !== undefined && day >= 1 && day <= 31) {
      const candidate = new Date(Date.UTC(year, mIdx, day));
      if (!match[3] && candidate.getTime() < now.getTime() - 86400000 * 7) {
        candidate.setUTCFullYear(year + 1);
      }
      parsedDates.push(candidate.toISOString().slice(0, 10));
    }
  }

  const nightsMatch = combinedText.match(/\b(\d+)\s*(?:night|nights|gece)\b/i);
  const nights = nightsMatch ? Math.max(1, Math.min(30, Number(nightsMatch[1]))) : null;

  if (parsedDates.length >= 2) {
    return { checkInDate: parsedDates[0], checkOutDate: parsedDates[1] };
  }
  if (parsedDates.length === 1 && nights) {
    return {
      checkInDate: parsedDates[0],
      checkOutDate: addDaysIso(new Date(`${parsedDates[0]}T12:00:00Z`), nights),
    };
  }

  if (/\b(tomorrow|yarın)\b/i.test(combinedText)) {
    const start = addDaysIso(now, 1);
    const end = addDaysIso(now, 1 + (nights || 1));
    return { checkInDate: start, checkOutDate: end };
  }
  if (/\b(today|tonight|bugün)\b/i.test(combinedText)) {
    const start = addDaysIso(now, 0);
    const end = addDaysIso(now, nights || 1);
    return { checkInDate: start, checkOutDate: end };
  }

  return {};
}

function extractGuestName(combinedText: string): string | null {
  const patterns = [
    /\b(?:my name is|i am|i'm|under the name|under|guest name is|name is|name:|adına|isim|benim adım|ben)\s+([A-ZÇĞİÖŞÜa-zçğıöşü]{2,}(?:\s+[A-ZÇĞİÖŞÜa-zçğıöşü]{2,}){0,2})/i,
    /\bfor\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,}(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]{1,})+)/,
  ];
  const stopWords = new Set(['today', 'tomorrow', 'tonight', 'night', 'nights', 'guests', 'guest', 'room', 'king', 'suite', 'deluxe', 'please', 'thanks', 'two', 'one', 'three']);
  for (const rx of patterns) {
    const m = combinedText.match(rx);
    if (m && m[1]) {
      const words = m[1]
        .trim()
        .split(/\s+/)
        .filter((w) => !stopWords.has(w.toLowerCase()));
      if (words.length >= 1) {
        return words
          .slice(0, 3)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      }
    }
  }
  return null;
}

export function generateLocalRagReply(
  message: string,
  companyName: string,
  retrieved: Array<{ chunk: { title: string; content: string }; score: number }>,
  targetLanguage: string,
  hotelRooms: HotelRoomType[] = [],
  recentUserHistory: string[] = []
): LocalBrainResponse {
  const detectedLang =
    targetLanguage === 'auto' ? detectLanguageHeuristic(message) : targetLanguage;
  const localEmo = analyzeTextEmotionLocal(message);
  const combinedHistory = [...recentUserHistory.slice(-4), message].join(' | ');
  const combinedLower = combinedHistory.toLowerCase();

  // Check if user wants to book a room offline (current turn or ongoing booking conversation)
  const isBookingIntent = /\b(book|reserve|reservation|stay|room for|rezervasyon|oda|ayırt)\b/i.test(
    combinedHistory
  );
  if (isBookingIntent && hotelRooms.length > 0) {
    const { checkInDate, checkOutDate } = extractLocalDates(combinedHistory);
    const guestName = extractGuestName(combinedHistory);
    const guestsMatch = combinedHistory.match(/\b(\d+)\s*(?:guest|guests|people|adult|adults|kişi|misafir)\b/i);
    const matchedRoom = hotelRooms.find((r) => {
      const words = r.name.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && w !== 'room');
      return words.some((w) => combinedLower.includes(w));
    });

    if (checkInDate && checkOutDate && guestName && matchedRoom) {
      const guests = guestsMatch ? Number(guestsMatch[1]) : 2;
      return {
        reply:
          detectedLang === 'tr'
            ? `Harika, ${guestName}! ${companyName} otelimizde ${checkInDate} - ${checkOutDate} tarihleri arası gecelik $${matchedRoom.ratePerNight} fiyatla ${matchedRoom.name} rezervasyonunuzu tamamladım.`
            : `Wonderful, ${guestName}! I have finalized your ${matchedRoom.name} at ${companyName} from ${checkInDate} to ${checkOutDate} at $${matchedRoom.ratePerNight} per night.`,
        detectedLanguage: detectedLang,
        robotExpression: 'happy',
        movementCue: 'nod',
        userEmotion: localEmo.emotion,
        emotionValence: localEmo.valence,
        emotionArousal: localEmo.arousal,
        emotionNote: localEmo.note,
        emotionTag: 'SMILE',
        reservationBooking: {
          shouldBook: true,
          guestName,
          roomType: matchedRoom.name,
          checkInDate,
          checkOutDate,
          guests,
        },
      };
    }

    const missing: string[] = [];
    if (!guestName) missing.push(detectedLang === 'tr' ? 'adınız' : 'your full name');
    if (!matchedRoom) missing.push(detectedLang === 'tr' ? 'oda tercihiniz' : 'room choice');
    if (!checkInDate || !checkOutDate) {
      missing.push(detectedLang === 'tr' ? 'giriş ve çıkış tarihleri' : 'check-in and check-out dates');
    }
    const roomList = hotelRooms
      .map((r) => `${r.name} ($${r.ratePerNight}/night)`)
      .join(', ');
    return {
      reply:
        detectedLang === 'tr'
          ? `Rezervasyon için lütfen ${missing.join(', ')} bilgisini paylaşın. Odalarımız: ${roomList}.`
          : `To finalize your booking, please share ${missing.join(', ')}. Available rooms: ${roomList}.`,
      detectedLanguage: detectedLang,
      robotExpression: 'curious',
      movementCue: 'lean_in',
      userEmotion: localEmo.emotion,
      emotionValence: localEmo.valence,
      emotionArousal: localEmo.arousal,
      emotionNote: localEmo.note,
      emotionTag: 'SMILE',
    };
  }

  const top = retrieved[0];

  // Common-sense hospitality, practical everyday questions, greetings, time/date, and general help
  const tryCommonSenseReply = (): { reply: string; expression: RobotExpression; movement: MovementCue; tag: 'SMILE' | 'EMPATHETIC' | 'SURPRISED' | 'NEUTRAL' } | null => {
    const q = message.trim();
    const ql = q.toLowerCase();
    const tr = detectedLang === 'tr';

    if (/^(hi|hello|hey|good morning|good afternoon|good evening|merhaba|selam|günaydın|iyi akşamlar)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Merhaba! ${companyName} oteline hoş geldiniz. Size nasıl yardımcı olabilirim?`
          : `Hello and welcome to ${companyName}! How may I help you today?`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(how are you|nasılsın|nasılsınız)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Harikayım, çok teşekkür ederim! Size nasıl yardımcı olabilirim?`
          : `I'm doing wonderfully, thank you for asking! How can I assist you today?`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(thank|thanks|teşekkür|sağ ol)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Rica ederim! Başka bir ihtiyacınız olursa buradayım.`
          : `You're very welcome! Let me know if you need anything else.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(what time|current time|saat kaç|what day|today's date|tarih|bugün günlerden)\b/i.test(ql)) {
      const now = new Date();
      const timeStr = now.toLocaleTimeString(tr ? 'tr-TR' : 'en-US', { hour: 'numeric', minute: '2-digit' });
      const dateStr = now.toLocaleDateString(tr ? 'tr-TR' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      return {
        reply: tr
          ? `Şu an saat ${timeStr}, günlerden ${dateStr}.`
          : `It is currently ${timeStr} on ${dateStr}.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(taxi|cab|uber|lyft|rideshare|transport|bus|train|metro|taksi|ulaşım)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Ana girişin önünde taksi durağımız var, ayrıca resepsiyondan hemen taksi veya özel araç çağırabiliriz.`
          : `Taxis stop right outside our main entrance, and we can call a cab or airport car for you immediately.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(luggage|baggage|bags|suitcase|valiz|bagaj|emanet)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Valizlerinizi girişten önce veya çıkıştan sonra resepsiyonumuzda ücretsiz olarak güvenle bırakabilirsiniz.`
          : `We offer complimentary luggage storage right at the front desk before check-in or after check-out.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(charger|adapter|plug|cable|usb|şarj|priz|adaptör)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Resepsiyonumuzda USB-C, Lightning ve uluslararası priz adaptörleri ücretsiz olarak mevcut; hemen verebiliriz.`
          : `We keep spare phone chargers and universal travel adapters right at the front desk for you to borrow.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(umbrella|rain|weather|cold|warm|coat|şemsiye|yağmur|hava)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Hava durumuna göre resepsiyonumuzdan ücretsiz şemsiye alabilirsiniz; dışarı çıkmadan önce size verebilirim.`
          : `You are welcome to borrow a complimentary umbrella from the front desk anytime you head outside.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(wake.?up|alarm|uyan|uyandır)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Odanız için sabah uyandırma servisi ayarlayabiliriz; istediğiniz saati ve oda numaranızı söylemeniz yeterli.`
          : `We can schedule a wake-up call for your room anytime—just let us know your room number and preferred time.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(towel|pillow|blanket|iron|hairdryer|toiletries|toothbrush|soap|clean|housekeeping|havlu|yastık|ütü|temizlik)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Ekstra havlu, yastık, ütü veya oda temizliği talebinizi kat hizmetlerimize hemen iletiyorum; odanıza 10-15 dakikada ulaştırılır.`
          : `We can send fresh towels, pillows, toiletries, or an iron up to your room within 10 to 15 minutes—just share your room number.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(key|keycard|locked out|door|room number|anahtar|kart|kapı)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Yeni oda kartı veya kilitli kapı desteği için lütfen kimliğinizle resepsiyon masasına uğrayın, ekibimiz anında yardımcı olsun.`
          : `For a new keycard or door access, please stop by the front desk with your ID and our staff will program a replacement right away.`,
        expression: 'empathetic',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(pharmacy|medicine|doctor|hospital|sick|headache|pain|eczane|ilaç|doktor|hastane|hasta)\b/i.test(ql)) {
      return {
        reply: tr
          ? `En yakın eczane otelimize yürüyerek birkaç dakika uzaklıkta; acil bir durumda hemen sağlık ekibi veya taksi yönlendirebiliriz.`
          : `There is a pharmacy just a few minutes away, and if you need urgent medical care our front desk can call a doctor or ambulance immediately.`,
        expression: 'empathetic',
        movement: 'tilt_left',
        tag: 'EMPATHETIC',
      };
    }

    if (/\b(restaurant|eat|food|dinner|lunch|coffee|cafe|drink|bar|yemek|restoran|kahve|akşam yemeği)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Otelimizin restoranı ve oda servisi hizmetinizdedir; ayrıca yürüyüş mesafesindeki yerel kafe ve restoranları da memnuniyetle önerebiliriz.`
          : `You can dine right here at our hotel or order room service, and there are great cafés and restaurants within a short walk.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(atm|cash|money|bank|exchange|credit card|pay|payment|invoice|receipt|fatura|kart|nakit|ödeme)\b/i.test(ql)) {
      return {
        reply: tr
          ? `Tüm kredi kartları, temassız ödeme ve nakit geçerlidir; faturanızı çıkışta basılı veya e-posta olarak alabilirsiniz.`
          : `We accept major credit cards, contactless pay, and cash, and we can provide a printed or emailed receipt at checkout.`,
        expression: 'happy',
        movement: 'nod',
        tag: 'SMILE',
      };
    }

    if (/\b(how much|calculate|plus|minus|times|divided|\d+\s*[+\-*/x]\s*\d+)\b/i.test(ql)) {
      const mathMatch = ql.match(/(\d+(?:\.\d+)?)\s*([+\-*/x])\s*(\d+(?:\.\d+)?)/);
      if (mathMatch) {
        const a = Number(mathMatch[1]);
        const op = mathMatch[2];
        const b = Number(mathMatch[3]);
        const ans =
          op === '+' ? a + b : op === '-' ? a - b : op === '*' || op === 'x' ? a * b : b !== 0 ? a / b : NaN;
        if (Number.isFinite(ans)) {
          return {
            reply: tr ? `Sonuç ${Number(ans.toFixed(2))}.` : `That comes to ${Number(ans.toFixed(2))}.`,
            expression: 'happy',
            movement: 'nod',
            tag: 'SMILE',
          };
        }
      }
    }

    return null;
  };

  // Prefer high-scoring trained hotel knowledge first, else common sense, else helpful RAG/smart fallback
  if (top && top.score >= 0.16) {
    const queryWords = message
      .toLowerCase()
      .replace(/[^a-z0-9çğıöşü\s]/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    const rawSnippet = top.chunk.content
      .replace(/^#+.*\n?/, '')
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const sentences = rawSnippet.match(/[^.!?]+[.!?]+/g) || [rawSnippet];

    // Pick the 1-2 sentences inside the chunk that match the guest's actual question best
    const rankedSentences = sentences
      .map((s, idx) => {
        const sl = s.toLowerCase();
        const hits = queryWords.reduce((acc, w) => (sl.includes(w) ? acc + 1 : acc), 0);
        return { s: s.trim(), score: hits * 10 - idx * 0.01 };
      })
      .sort((a, b) => b.score - a.score);

    const bestTwo =
      rankedSentences[0]?.score > 0
        ? rankedSentences.slice(0, 2).map((x) => x.s)
        : sentences.slice(0, 2).map((x) => x.trim());

    let cleanSnippet = bestTwo.join(' ').trim();
    if (cleanSnippet.length > 180) {
      cleanSnippet = `${cleanSnippet.slice(0, 177).replace(/\s+\S*$/, '')}.`;
    }

    const isNegative =
      localEmo.emotion === 'stress' ||
      localEmo.emotion === 'frustration' ||
      localEmo.emotion === 'sadness';

    return {
      reply: cleanSnippet,
      detectedLanguage: detectedLang,
      robotExpression: isNegative ? 'empathetic' : 'happy',
      movementCue: isNegative ? 'lean_in' : 'nod',
      userEmotion: localEmo.emotion,
      emotionValence: localEmo.valence,
      emotionArousal: localEmo.arousal,
      emotionNote: localEmo.note,
      emotionTag: isNegative ? 'EMPATHETIC' : 'SMILE',
    };
  }

  const commonSense = tryCommonSenseReply();
  if (commonSense) {
    return {
      reply: commonSense.reply,
      detectedLanguage: detectedLang,
      robotExpression: commonSense.expression,
      movementCue: commonSense.movement,
      userEmotion: localEmo.emotion,
      emotionValence: localEmo.valence,
      emotionArousal: localEmo.arousal,
      emotionNote: localEmo.note,
      emotionTag: commonSense.tag,
    };
  }

  if (top && top.score >= 0.08) {
    const rawSnippet = top.chunk.content
      .replace(/^#+.*\n?/, '')
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const sentences = rawSnippet.match(/[^.!?]+[.!?]+/g);
    let cleanSnippet = sentences ? sentences.slice(0, 2).join(' ').trim() : rawSnippet;
    if (cleanSnippet.length > 170) {
      cleanSnippet = `${cleanSnippet.slice(0, 167).replace(/\s+\S*$/, '')}.`;
    }
    return {
      reply: cleanSnippet,
      detectedLanguage: detectedLang,
      robotExpression: 'happy',
      movementCue: 'nod',
      userEmotion: localEmo.emotion,
      emotionValence: localEmo.valence,
      emotionArousal: localEmo.arousal,
      emotionNote: localEmo.note,
      emotionTag: 'SMILE',
    };
  }

  return {
    reply:
      detectedLang === 'tr'
        ? `Elbette yardımcı olmaya çalışayım—bunu resepsiyon masamızla hemen doğrulayıp size net bilgi verebilirim.`
        : `I'd be happy to help with that—let me check with our front-desk team so we take care of you right away.`,
    detectedLanguage: detectedLang,
    robotExpression: 'happy',
    movementCue: 'nod',
    userEmotion: localEmo.emotion,
    emotionValence: localEmo.valence,
    emotionArousal: localEmo.arousal,
    emotionNote: localEmo.note,
    emotionTag: 'SMILE',
  };
}
