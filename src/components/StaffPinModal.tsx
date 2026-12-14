import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface StaffPinModalProps {
  expectedPin: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export const StaffPinModal: React.FC<StaffPinModalProps> = ({
  expectedPin,
  onSuccess,
  onCancel,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === expectedPin.trim()) {
      onSuccess();
    } else {
      setError('Incorrect staff PIN.');
      setPinInput('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#0B0E17] border border-[#1E2636] rounded-lg p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-100">
            <Lock className="w-4 h-4 text-cyan-400" />
            <span>Staff Back-Office Access</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4 leading-relaxed">
          Enter the hotel staff PIN to open Bookings, Hotel Training, 3D Avatar settings, and Desk Security.
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              setError(null);
            }}
            placeholder="Enter Staff PIN"
            className="w-full px-3.5 py-2.5 text-sm bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
          />

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 mt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 text-xs text-slate-300 bg-[#111622] hover:bg-[#171E2E] border border-[#1E2636] rounded"
            >
              Back to Receptionist
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded"
            >
              Unlock Portal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
