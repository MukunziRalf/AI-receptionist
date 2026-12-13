import type { HotelReservation, HotelRoomType } from '../types/companion';

export interface KnowledgeChunk {
  id: string;
  title: string;
  content: string;
  embedding?: number[];
}

export interface HotelTrainingFields {
  hotelName: string;
  location: string;
  checkInTime: string;
  checkOutTime: string;
  wifiInfo: string;
  diningInfo: string;
  amenitiesInfo: string;
  policiesInfo: string;
  extraNotes: string;
  rooms: HotelRoomType[];
}

export interface BusinessProfile {
  id: string;
  companyName: string;
  industry: 'hotel' | 'restaurant' | 'company' | 'clinic';
  receptionistTitle: string;
  rawDocument: string;
  chunks: KnowledgeChunk[];
  hotelTraining?: HotelTrainingFields;
  lastTrainedAt?: number;
}

export interface RetrievedChunk {
  chunk: KnowledgeChunk;
  score: number;
}

export const DEFAULT_HOTEL_ROOMS: HotelRoomType[] = [
  {
    id: 'room-std-queen',
    name: 'Standard Queen Room',
    ratePerNight: 149,
    maxGuests: 2,
    beds: '1 Queen Bed',
    amenities: 'City view, rainfall shower, high-speed Wi-Fi, espresso machine',
  },
  {
    id: 'room-deluxe-king',
    name: 'Deluxe King Room',
    ratePerNight: 189,
    maxGuests: 2,
    beds: '1 King Bed',
    amenities: 'Balcony, soaking tub, workspace, breakfast & thermal pool access',
  },
  {
    id: 'room-harbor-suite',
    name: 'Panoramic Harbor Suite',
    ratePerNight: 340,
    maxGuests: 4,
    beds: '1 King Bed + Sofa Bed',
    amenities: 'Separate lounge, panoramic harbor view, complimentary valet & late 2 PM checkout',
  },
  {
    id: 'room-family-suite',
    name: 'Family Two-Bedroom Suite',
    ratePerNight: 420,
    maxGuests: 6,
    beds: '1 King Bed + 2 Queen Beds',
    amenities: 'Adjoining rooms, dining nook, complimentary breakfast for up to 6 guests',
  },
];

export const DEFAULT_HOTEL_TRAINING: HotelTrainingFields = {
  hotelName: 'Aurora Grand Hotel',
  location: '420 Waterfront Promenade, Harbor District (18 min from International Airport)',
  checkInTime: '3:00 PM (Early check-in from 12:00 PM is $40 subject to availability)',
  checkOutTime: '11:00 AM (Late check-out until 2:00 PM is $55 or complimentary for loyalty members)',
  wifiInfo: 'Network "AuroraGuest" — connect using your room number & last name, or passkey "Aurora2026".',
  diningInfo:
    'Complimentary artisan breakfast buffet daily 6:30 AM – 10:30 AM (Atrium Conservatory, Floor 2) with vegan, gluten-free, and halal selections. Rooftop Bistro serves dinner 5:00 PM – 11:00 PM. 24-hour in-room dining available.',
  amenitiesInfo:
    '24-hour fitness studio, heated indoor thermal pool, Aurora Thermal Spa (8:00 AM – 9:00 PM, ext. 4400), complimentary electric airport shuttle every 30 minutes (5:00 AM – 11:30 PM), and EV valet parking ($38/night).',
  policiesInfo:
    'Free cancellation up to 24 hours before check-in; late cancellation incurs a 1-night fee. Dogs under 25 lbs welcome in Garden Wing rooms ($65/stay); service animals stay free. 100% smoke-free property.',
  extraNotes:
    'Front desk can arrange private harbor tours, luggage storage before check-in or after check-out, and airport car transfers.',
  rooms: DEFAULT_HOTEL_ROOMS,
};

export function compileHotelTrainingDocument(fields: HotelTrainingFields): string {
  const roomLines = fields.rooms
    .map(
      (r) =>
        `- ${r.name}: $${r.ratePerNight}/night (up to ${r.maxGuests} guests, ${r.beds}). Includes: ${r.amenities}.`
    )
    .join('\n');

  return [
    `# ${fields.hotelName} — Official Hotel Knowledge & Reservation Guide`,
    `Location & Contact:\n${fields.hotelName} is located at ${fields.location}.`,
    `Room Types, Rates & Reservations:\n${roomLines || 'Contact front desk for custom room availability.'}\nReservations can be booked directly with the receptionist by providing guest name, room type, check-in date, and check-out date.`,
    `Check-In & Check-Out:\nCheck-in starts at ${fields.checkInTime}. Check-out is by ${fields.checkOutTime}.`,
    `Wi-Fi & Connectivity:\n${fields.wifiInfo}`,
    `Dining & Breakfast:\n${fields.diningInfo}`,
    `Spa, Pool, Shuttle & Parking:\n${fields.amenitiesInfo}`,
    `Hotel Policies (Cancellation, Pets & Smoking):\n${fields.policiesInfo}`,
    fields.extraNotes.trim() ? `Concierge & Special Services:\n${fields.extraNotes.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const BUSINESS_PROFILES: Omit<BusinessProfile, 'chunks'>[] = [
  {
    id: 'aurora-hotel',
    companyName: DEFAULT_HOTEL_TRAINING.hotelName,
    industry: 'hotel',
    receptionistTitle: 'Hotel Receptionist & Concierge',
    hotelTraining: DEFAULT_HOTEL_TRAINING,
    rawDocument: compileHotelTrainingDocument(DEFAULT_HOTEL_TRAINING),
  },
  {
    id: 'osteria-verde',
    companyName: 'Osteria Verde',
    industry: 'restaurant',
    receptionistTitle: 'Host & Guest Concierge',
    rawDocument: `# Osteria Verde — Seasonal Menu & Dining Guide

Hours & Reservations:
Open Tuesday through Sunday from 11:30 AM to 10:30 PM (closed Mondays). Reservations for parties of 1 to 6 can be seated immediately or booked via our host desk. Parties of 7+ require a private dining reservation.

Signature Dishes & Pricing:
- Truffle Mushroom Risotto (Vegan, Gluten-Free): $26 — Carnaroli rice, wild porcini, black truffle oil, aged cashew crema.
- Charred Heirloom Cauliflower Steak (Vegan, Nut-Free): $24 — Smoked harissa glaze, herb quinoa, pomegranate.
- Wild-Caught Sea Bass: $36 — Fennel pollen crust, saffron broth, charred baby leeks.
- Handmade Spinach Tagliatelle (Vegetarian): $25 — Roasted garlic butter, Meyer lemon zest.

Dietary & Allergen Policy:
100% of our pasta sauces can be prepared gluten-free (+$3) upon request. We operate a separate nut-free prep station for guests with severe allergies.

Beverages & Corkage:
Zero-proof botanical cocktails are $14. Wine pairing flight is $45. Outside wine corkage fee is $30 per bottle (max 2 bottles per table).

Location & Valet:
Located at 420 Cedar Promenade. Evening valet parking is $12 with dining validation.`,
  },
  {
    id: 'meridian-clinic',
    companyName: 'Meridian Health & Wellness',
    industry: 'clinic',
    receptionistTitle: 'Patient Welcome Coordinator',
    rawDocument: `# Meridian Health & Wellness — Patient Desk FAQ

Clinic Hours:
Monday to Friday 7:30 AM – 7:00 PM; Saturday 9:00 AM – 3:00 PM; Closed Sunday.

Walk-Ins & Lab Testing:
Same-day urgent care walk-ins are seen within 20–30 minutes. Fasting blood draw lab hours are 7:30 AM to 11:30 AM Monday through Saturday.

Insurance & Self-Pay:
We accept BlueCross, Aetna, Cigna, UnitedHealthcare, and Medicare. Self-pay standard consultation is $120.

Parking & Accessibility:
Validated patient parking is available in Garage B (Level P1, direct elevator to Lobby). Wheelchair assistance is available at the main entrance.`,
  },
];

export function calculateNights(checkInDate: string, checkOutDate: string): number {
  const start = new Date(`${checkInDate}T12:00:00`);
  const end = new Date(`${checkOutDate}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}

export function createHotelReservationRecord(params: {
  hotelName: string;
  guestName: string;
  roomType: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number;
  specialRequests?: string;
  rooms?: HotelRoomType[];
  bookedVia: 'ai_receptionist' | 'desk_form';
}): HotelReservation {
  const catalog = params.rooms && params.rooms.length > 0 ? params.rooms : DEFAULT_HOTEL_ROOMS;
  const normalizedTarget = params.roomType.toLowerCase();
  const matchedRoom =
    catalog.find((r) => r.name.toLowerCase() === normalizedTarget) ||
    catalog.find(
      (r) =>
        normalizedTarget.includes(r.name.toLowerCase().split(' ')[0]) ||
        r.name.toLowerCase().includes(normalizedTarget)
    ) ||
    catalog[0];

  const nights = calculateNights(params.checkInDate, params.checkOutDate);
  const ratePerNight = matchedRoom.ratePerNight;
  const totalEstimate = nights * ratePerNight;
  const prefix = params.hotelName
    .split(/\s+/)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase()
    .slice(0, 3) || 'HTL';
  const codeNum = Math.floor(1000 + Math.random() * 9000);

  return {
    id: `res-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    confirmationCode: `${prefix}-${codeNum}`,
    hotelName: params.hotelName,
    guestName: params.guestName.trim(),
    roomType: matchedRoom.name,
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    nights,
    guests: Math.max(1, params.guests || 1),
    ratePerNight,
    totalEstimate,
    specialRequests: params.specialRequests?.trim() || undefined,
    status: 'confirmed',
    bookedVia: params.bookedVia,
    createdAt: Date.now(),
  };
}

export function chunkKnowledgeText(rawDocument: string): KnowledgeChunk[] {
  const blocks = rawDocument
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter((b) => b.length > 12);

  return blocks.map((block, index) => {
    const lines = block.split('\n');
    const firstLine = lines[0].replace(/^#+\s*/, '').replace(/:$/, '').trim();
    const title = firstLine.length > 48 ? `${firstLine.slice(0, 45)}...` : firstLine;
    return {
      id: `chunk-${index + 1}`,
      title: title || `Section ${index + 1}`,
      content: block,
    };
  });
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

// Local BM25-like lexical scoring fallback (100% offline capable)
export function retrieveChunksLocal(
  query: string,
  chunks: KnowledgeChunk[],
  topK = 4
): RetrievedChunk[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0 || chunks.length === 0) {
    return chunks.slice(0, topK).map((chunk) => ({ chunk, score: 0.25 }));
  }

  const docFreq = new Map<string, number>();
  const tokenizedDocs = chunks.map((c) => {
    const tokens = tokenize(`${c.title} ${c.content}`);
    const unique = new Set(tokens);
    unique.forEach((tok) => docFreq.set(tok, (docFreq.get(tok) || 0) + 1));
    return tokens;
  });

  const N = chunks.length;
  const scored: RetrievedChunk[] = chunks.map((chunk, idx) => {
    const docTokens = tokenizedDocs[idx];
    let score = 0;
    for (const qt of qTokens) {
      let tf = 0;
      for (const dt of docTokens) {
        if (dt === qt || (qt.length > 3 && dt.includes(qt))) tf++;
      }
      if (tf > 0) {
        const df = docFreq.get(qt) || 1;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += idf * ((tf * 2.2) / (tf + 1.2));
      }
    }
    const normalized = Math.min(0.99, score / Math.max(1.5, qTokens.length * 1.4));
    return { chunk, score: Number(normalized.toFixed(3)) };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function retrieveChunksHybrid(
  query: string,
  queryEmbedding: number[] | null,
  chunks: KnowledgeChunk[],
  topK = 4
): RetrievedChunk[] {
  const localScores = retrieveChunksLocal(query, chunks, chunks.length);
  const localMap = new Map(localScores.map((r) => [r.chunk.id, r.score]));

  if (!queryEmbedding || !chunks.some((c) => c.embedding && c.embedding.length === queryEmbedding.length)) {
    return localScores.slice(0, topK);
  }

  const combined = chunks.map((chunk) => {
    const vecSim =
      chunk.embedding && chunk.embedding.length === queryEmbedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding))
        : 0;
    const lexSim = localMap.get(chunk.id) || 0;
    const score = Number((vecSim * 0.72 + lexSim * 0.28).toFixed(3));
    return { chunk, score };
  });

  return combined.sort((a, b) => b.score - a.score).slice(0, topK);
}
