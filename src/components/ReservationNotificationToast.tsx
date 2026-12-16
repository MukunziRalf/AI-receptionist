import React from 'react';
import { BellRing, CalendarCheck2, CheckCircle2, X } from 'lucide-react';
import type { HotelReservation } from '../types/companion';

interface ReservationNotificationToastProps {
  booking: HotelReservation | null;
  onDismiss: () => void;
  onViewBookings?: () => void;
  variant?: 'customer' | 'staff';
}

export function playReservationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 warm hospitality chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.38);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.4);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Ignore autoplay restriction errors
  }
}

export const ReservationNotificationToast: React.FC<ReservationNotificationToastProps> = ({
  booking,
  onDismiss,
  onViewBookings,
  variant = 'customer',
}) => {
  if (!booking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-md bg-[#0B1419]/95 backdrop-blur-md border border-emerald-400/50 shadow-2xl shadow-emerald-950/50 rounded-xl p-4 text-emerald-50"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 mt-0.5">
            {variant === 'staff' ? (
              <BellRing className="w-4 h-4 text-emerald-300" />
            ) : (
              <CalendarCheck2 className="w-4 h-4 text-emerald-300" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {variant === 'staff' ? 'New Reservation Finalized' : 'Reservation Confirmed'}
              </span>
            </div>
            <div className="text-sm font-semibold text-white mt-0.5 truncate">
              {booking.guestName} · {booking.roomType}
            </div>
            <div className="text-xs text-emerald-100/85 mt-1 leading-relaxed">
              {booking.checkInDate} → {booking.checkOutDate} ({booking.nights}{' '}
              {booking.nights === 1 ? 'night' : 'nights'}) · Est.{' '}
              <span className="font-semibold text-white">${booking.totalEstimate}</span>
            </div>
            <div className="mt-1.5 inline-flex items-center gap-2 text-[11px] font-mono text-emerald-200 bg-emerald-500/15 border border-emerald-400/25 rounded px-2 py-0.5">
              <span>Code: {booking.confirmationCode}</span>
              <span className="text-emerald-400/60">•</span>
              <span>
                {booking.bookedVia === 'ai_receptionist' ? 'AI Concierge' : 'Front Desk'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss reservation notification"
          className="p-1 text-emerald-300/70 hover:text-white rounded transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 pt-2.5 border-t border-emerald-500/20 flex items-center justify-end gap-2">
        {variant === 'staff' && onViewBookings && (
          <button
            type="button"
            onClick={() => {
              onViewBookings();
              onDismiss();
            }}
            className="px-3 py-1.5 text-xs font-medium bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded transition-colors"
          >
            View in Bookings
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 rounded transition-colors"
        >
          {variant === 'staff' ? 'Acknowledge' : 'Done'}
        </button>
      </div>
    </div>
  );
};
