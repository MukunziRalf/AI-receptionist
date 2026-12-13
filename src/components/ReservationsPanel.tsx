import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Plus, Trash2, UserCheck } from 'lucide-react';
import type { HotelReservation, HotelRoomType } from '../types/companion';
import { calculateNights } from '../utils/ragKnowledgeBase';

interface ReservationsPanelProps {
  hotelName: string;
  rooms: HotelRoomType[];
  reservations: HotelReservation[];
  onCreateReservation: (input: {
    guestName: string;
    roomType: string;
    checkInDate: string;
    checkOutDate: string;
    guests: number;
    specialRequests?: string;
  }) => void;
  onCancelReservation: (id: string) => void;
  onDeleteReservation: (id: string) => void;
}

function getIsoDateOffset(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

export const ReservationsPanel: React.FC<ReservationsPanelProps> = ({
  hotelName,
  rooms,
  reservations,
  onCreateReservation,
  onCancelReservation,
  onDeleteReservation,
}) => {
  const [guestName, setGuestName] = useState('');
  const [roomType, setRoomType] = useState(rooms[0]?.name || 'Deluxe King Room');
  const [checkInDate, setCheckInDate] = useState(() => getIsoDateOffset(1));
  const [checkOutDate, setCheckOutDate] = useState(() => getIsoDateOffset(3));
  const [guests, setGuests] = useState(2);
  const [specialRequests, setSpecialRequests] = useState('');
  const [showNewForm, setShowNewForm] = useState(true);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.name === roomType) || rooms[0],
    [rooms, roomType]
  );

  const previewNights = calculateNights(checkInDate, checkOutDate);
  const previewTotal = previewNights * (selectedRoom?.ratePerNight || 189);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim()) return;
    onCreateReservation({
      guestName: guestName.trim(),
      roomType: selectedRoom?.name || roomType,
      checkInDate,
      checkOutDate,
      guests,
      specialRequests,
    });
    setGuestName('');
    setSpecialRequests('');
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Header Summary */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between gap-3 mb-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <CalendarCheck2 className="w-4 h-4 text-cyan-400" />
            <span>{hotelName} Reservations</span>
          </div>
          <button
            type="button"
            onClick={() => setShowNewForm((s) => !s)}
            className="flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showNewForm ? 'Hide Form' : 'New Booking'}</span>
          </button>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Guests can book by speaking or chatting with the receptionist, or you can enter a front-desk reservation directly below.
        </p>
      </div>

      {/* Quick Desk Reservation Form */}
      {showNewForm && (
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 p-3.5 bg-[#07090E] border border-[#1E2636] rounded"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Guest Full Name
              </label>
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Maya Patel"
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Room Selection
              </label>
              <select
                value={selectedRoom?.name || roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name} (${r.ratePerNight}/night)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Check-In</label>
              <input
                type="date"
                value={checkInDate}
                onChange={(e) => setCheckInDate(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Check-Out</label>
              <input
                type="date"
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                className="w-full px-2 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">Guests</label>
              <input
                type="number"
                min={1}
                max={selectedRoom?.maxGuests || 6}
                value={guests}
                onChange={(e) => setGuests(Number(e.target.value) || 1)}
                className="w-full px-2 py-1.5 text-xs font-mono bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <input
            type="text"
            value={specialRequests}
            onChange={(e) => setSpecialRequests(e.target.value)}
            placeholder="Special requests (high floor, late arrival, airport pickup...)"
            className="w-full px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
          />

          <div className="flex items-center justify-between pt-1">
            <div className="text-xs font-mono text-slate-300 tabular-nums">
              {previewNights} {previewNights === 1 ? 'night' : 'nights'} · Est.{' '}
              <span className="text-cyan-300 font-semibold">${previewTotal}</span>
            </div>
            <button
              type="submit"
              disabled={!guestName.trim()}
              className="px-3.5 py-1.5 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 rounded transition-colors"
            >
              Confirm Reservation
            </button>
          </div>
        </form>
      )}

      {/* Active Reservations Ledger */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-300">
            Reservation Ledger ({reservations.length})
          </span>
          <span className="text-[11px] font-mono text-slate-500">Stored Locally</span>
        </div>

        {reservations.length === 0 ? (
          <div className="p-4 bg-[#07090E] border border-[#1E2636] rounded text-xs text-slate-500 text-center">
            No bookings yet. Ask the receptionist to book a room or use the form above.
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {reservations.map((res) => {
              const isCancelled = res.status === 'cancelled';
              return (
                <div
                  key={res.id}
                  className={`p-3 bg-[#07090E] border rounded ${
                    isCancelled ? 'border-[#1E2636] opacity-60' : 'border-[#23314A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {res.guestName}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-cyan-300 shrink-0">
                      {res.confirmationCode}
                    </span>
                  </div>

                  <div className="text-xs text-slate-300">
                    {res.roomType} · {res.guests} {res.guests === 1 ? 'guest' : 'guests'}
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                    <span>
                      {res.checkInDate} → {res.checkOutDate} ({res.nights}n)
                    </span>
                    <span className="text-slate-200 font-semibold">${res.totalEstimate}</span>
                  </div>

                  {res.specialRequests && (
                    <div className="text-[11px] text-slate-400 mt-1.5">
                      Note: {res.specialRequests}
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[#1E2636]/70 text-[11px]">
                    <span className="font-mono text-slate-500">
                      {res.status === 'cancelled'
                        ? 'Cancelled'
                        : res.bookedVia === 'ai_receptionist'
                          ? 'Booked via AI Receptionist'
                          : 'Front Desk Entry'}
                    </span>
                    <div className="flex items-center gap-3">
                      {!isCancelled && (
                        <button
                          type="button"
                          onClick={() => onCancelReservation(res.id)}
                          className="text-amber-300 hover:text-amber-200"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteReservation(res.id)}
                        className="text-slate-500 hover:text-rose-400"
                        title="Remove entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
