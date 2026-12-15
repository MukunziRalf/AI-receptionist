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

export function generateLocalRagReply(
  message: string,
  companyName: string,
  retrieved: Array<{ chunk: { title: string; content: string }; score: number }>,
  targetLanguage: string,
  hotelRooms: HotelRoomType[] = []
): LocalBrainResponse {
  const detectedLang =
    targetLanguage === 'auto' ? detectLanguageHeuristic(message) : targetLanguage;
  const localEmo = analyzeTextEmotionLocal(message);
  const lower = message.toLowerCase();

  // Check if user wants to book a room offline
  const isBookingIntent = /\b(book|reserve|reservation|stay|room for|rezervasyon|oda|ayırt)\b/i.test(message);
  if (isBookingIntent && hotelRooms.length > 0) {
    const isoDates = message.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
    const nameMatch = message.match(/\b(?:for|under|name is|name:|adına|isim)\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?:\s+[A-ZÇĞİÖŞÜ][a-zçğıöşü]+)+)/);
    const guestsMatch = message.match(/\b(\d+)\s*(?:guest|guests|people|adult|adults|kişi|misafir)\b/i);
    const matchedRoom = hotelRooms.find((r) => {
      const words = r.name.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
      return words.some((w) => lower.includes(w));
    });

    if (isoDates.length >= 2 && nameMatch && matchedRoom) {
      const checkInDate = isoDates[0];
      const checkOutDate = isoDates[1];
      const guestName = nameMatch[1].trim();
      const guests = guestsMatch ? Number(guestsMatch[1]) : 2;
      return {
        reply:
          detectedLang === 'tr'
            ? `Harika, ${guestName}! ${companyName} otelimizde ${checkInDate} - ${checkOutDate} tarihleri arası gecelik $${matchedRoom.ratePerNight} fiyatla ${matchedRoom.name} rezervasyonunuzu oluşturdum.`
            : `Wonderful, ${guestName}! I have booked your ${matchedRoom.name} at ${companyName} from ${checkInDate} to ${checkOutDate} at $${matchedRoom.ratePerNight} per night.`,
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

    const roomList = hotelRooms
      .map((r) => `${r.name} ($${r.ratePerNight}/night)`)
      .join(', ');
    return {
      reply:
        detectedLang === 'tr'
          ? `${companyName} otelimizde sizin için memnuniyetle oda rezervasyonu yapabilirim. Oda seçeneklerimiz: ${roomList}. Lütfen adınızı, tercih ettiğiniz odayı ve giriş/çıkış tarihlerinizi (YYYY-AA-GG) paylaşın.`
          : `I would be delighted to reserve a room at ${companyName}. Our options are ${roomList}. Please share your full name, preferred room, and check-in/check-out dates (YYYY-MM-DD), or use the Bookings tab.`,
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

  if (!top || top.score < 0.12) {
    return {
      reply:
        detectedLang === 'tr'
          ? `Bu ayrıntıyı ${companyName} otel rehberinde bulamadım. Resepsiyondaki insan ekibimizle görüşmek ister misiniz?`
          : `I could not find that exact detail in ${companyName}'s trained handbook. Would you like me to connect you with a human staff member at the front desk?`,
      detectedLanguage: detectedLang,
      robotExpression: 'empathetic',
      movementCue: 'tilt_left',
      userEmotion: localEmo.emotion,
      emotionValence: localEmo.valence,
      emotionArousal: localEmo.arousal,
      emotionNote: localEmo.note,
      emotionTag: 'EMPATHETIC',
    };
  }

  // Strip markdown heading from the matched chunk for clean spoken output
  const cleanSnippet = top.chunk.content
    .replace(/^#+.*\n?/, '')
    .replace(/\n+/g, ' ')
    .trim();

  const isNegative =
    localEmo.emotion === 'stress' ||
    localEmo.emotion === 'frustration' ||
    localEmo.emotion === 'sadness';

  return {
    reply:
      detectedLang === 'tr'
        ? `${cleanSnippet} ${companyName} otelimizde oda rezervasyonu yapmak veya başka bir konuda yardım almak isterseniz lütfen söyleyin.`
        : `${cleanSnippet} Please let me know if you would like to reserve a room or need anything else at ${companyName}.`,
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
