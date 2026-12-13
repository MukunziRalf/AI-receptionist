import React, { useEffect, useRef, useState } from 'react';
import {
  BedDouble,
  CheckCircle2,
  Database,
  FileUp,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { HotelRoomType } from '../types/companion';
import {
  BUSINESS_PROFILES,
  DEFAULT_HOTEL_TRAINING,
  type BusinessProfile,
  type HotelTrainingFields,
  type RetrievedChunk,
} from '../utils/ragKnowledgeBase';

interface KnowledgeRagPanelProps {
  ragEnabled: boolean;
  onToggleRag: (enabled: boolean) => void;
  activeProfile: BusinessProfile;
  onSelectPresetProfile: (profileId: string) => void;
  onUpdateDocument: (companyName: string, receptionistTitle: string, rawDocument: string) => void;
  onTrainHotel: (
    fields: HotelTrainingFields,
    receptionistTitle: string
  ) => Promise<void>;
  onIndexEmbeddings: () => Promise<void>;
  isIndexing: boolean;
  hasVectorEmbeddings: boolean;
  lastRetrieved: RetrievedChunk[];
}

export const KnowledgeRagPanel: React.FC<KnowledgeRagPanelProps> = ({
  ragEnabled,
  onToggleRag,
  activeProfile,
  onSelectPresetProfile,
  onUpdateDocument,
  onTrainHotel,
  onIndexEmbeddings,
  isIndexing,
  hasVectorEmbeddings,
  lastRetrieved,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editorMode, setEditorMode] = useState<'hotel_builder' | 'raw_doc'>('hotel_builder');
  const [hotelForm, setHotelForm] = useState<HotelTrainingFields>(
    activeProfile.hotelTraining || {
      ...DEFAULT_HOTEL_TRAINING,
      hotelName: activeProfile.companyName,
    }
  );
  const [roleTitle, setRoleTitle] = useState<string>(activeProfile.receptionistTitle);
  const [trainedNotice, setTrainedNotice] = useState<string | null>(null);

  useEffect(() => {
    setRoleTitle(activeProfile.receptionistTitle);
    if (activeProfile.hotelTraining) {
      setHotelForm(activeProfile.hotelTraining);
    }
  }, [activeProfile.id, activeProfile.receptionistTitle, activeProfile.hotelTraining]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.[^.]+$/, '');
    onUpdateDocument(
      baseName || activeProfile.companyName,
      activeProfile.receptionistTitle,
      text
    );
    setEditorMode('raw_doc');
    setTrainedNotice(`Loaded "${file.name}" into knowledge index.`);
    e.target.value = '';
  };

  const handleAddRoom = () => {
    const nextRoom: HotelRoomType = {
      id: `room-${Date.now()}`,
      name: 'Executive Suite',
      ratePerNight: 260,
      maxGuests: 3,
      beds: '1 King Bed',
      amenities: 'High-speed Wi-Fi, lounge seating, breakfast included',
    };
    setHotelForm((prev) => ({
      ...prev,
      rooms: [...prev.rooms, nextRoom],
    }));
  };

  const handleUpdateRoom = (id: string, patch: Partial<HotelRoomType>) => {
    setHotelForm((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleRemoveRoom = (id: string) => {
    setHotelForm((prev) => ({
      ...prev,
      rooms: prev.rooms.filter((r) => r.id !== id),
    }));
  };

  const handleTrainSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrainedNotice(null);
    await onTrainHotel(hotelForm, roleTitle);
    setTrainedNotice(
      `AI trained on ${hotelForm.hotelName} (${hotelForm.rooms.length} room types & full hotel guide).`
    );
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Grounded Receptionist RAG Header */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Database className="w-4 h-4 text-cyan-400" />
            <span>Hotel Training & Knowledge Base</span>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={ragEnabled}
              onChange={(e) => onToggleRag(e.target.checked)}
              className="accent-cyan-500 rounded"
            />
            <span>Strict Grounding</span>
          </label>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Train the receptionist on your hotel rooms, rates, policies, and amenities so she answers every guest question accurately and books verified reservations.
        </p>
      </div>

      {/* Editor Mode Switch + Upload */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1E2636]">
        <div className="flex items-center gap-1 p-0.5 bg-[#07090E] border border-[#1E2636] rounded text-xs">
          <button
            type="button"
            onClick={() => setEditorMode('hotel_builder')}
            className={`px-2.5 py-1 rounded transition-colors ${
              editorMode === 'hotel_builder'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Hotel Trainer
          </button>
          <button
            type="button"
            onClick={() => setEditorMode('raw_doc')}
            className={`px-2.5 py-1 rounded transition-colors ${
              editorMode === 'raw_doc'
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Raw Document ({activeProfile.chunks.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#111622] border border-[#1E2636] hover:border-slate-600 text-slate-200 rounded transition-colors"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Upload Hotel File</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.json"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
        </div>
      </div>

      {trainedNotice && (
        <div className="flex items-center gap-2 px-3 py-2 bg-emerald-500/10 border border-emerald-500/40 rounded text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{trainedNotice}</span>
        </div>
      )}

      {editorMode === 'hotel_builder' ? (
        <form onSubmit={(e) => void handleTrainSubmit(e)} className="flex flex-col gap-4">
          {/* Hotel Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Hotel Name
              </label>
              <input
                type="text"
                required
                value={hotelForm.hotelName}
                onChange={(e) => setHotelForm({ ...hotelForm, hotelName: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Receptionist Title
              </label>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Address & Location Details
            </label>
            <input
              type="text"
              value={hotelForm.location}
              onChange={(e) => setHotelForm({ ...hotelForm, location: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Room Inventory & Rates */}
          <div className="pt-2 border-t border-[#1E2636]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                <BedDouble className="w-3.5 h-3.5 text-cyan-400" />
                <span>Room Types & Nightly Rates</span>
              </div>
              <button
                type="button"
                onClick={handleAddRoom}
                className="flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Room</span>
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {hotelForm.rooms.map((room) => (
                <div
                  key={room.id}
                  className="p-2.5 bg-[#07090E] border border-[#1E2636] rounded flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={room.name}
                      onChange={(e) => handleUpdateRoom(room.id, { name: e.target.value })}
                      placeholder="Room Name"
                      className="flex-1 min-w-0 px-2 py-1 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs text-slate-400">$</span>
                      <input
                        type="number"
                        min={1}
                        value={room.ratePerNight}
                        onChange={(e) =>
                          handleUpdateRoom(room.id, { ratePerNight: Number(e.target.value) || 0 })
                        }
                        className="w-16 px-2 py-1 text-xs font-mono bg-[#0B0E17] border border-[#1E2636] rounded text-cyan-300 tabular-nums focus:outline-none focus:border-cyan-500"
                      />
                      <span className="text-[11px] text-slate-500">/nt</span>
                    </div>
                    {hotelForm.rooms.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRoom(room.id)}
                        className="text-slate-500 hover:text-rose-400 p-1"
                        title="Remove room type"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={room.beds}
                      onChange={(e) => handleUpdateRoom(room.id, { beds: e.target.value })}
                      placeholder="Bed configuration"
                      className="px-2 py-1 text-[11px] bg-[#0B0E17] border border-[#1E2636] rounded text-slate-300 focus:outline-none focus:border-cyan-500"
                    />
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={room.maxGuests}
                      onChange={(e) =>
                        handleUpdateRoom(room.id, { maxGuests: Number(e.target.value) || 1 })
                      }
                      placeholder="Max guests"
                      className="px-2 py-1 text-[11px] font-mono bg-[#0B0E17] border border-[#1E2636] rounded text-slate-300 focus:outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      value={room.amenities}
                      onChange={(e) => handleUpdateRoom(room.id, { amenities: e.target.value })}
                      placeholder="Key perks"
                      className="px-2 py-1 text-[11px] bg-[#0B0E17] border border-[#1E2636] rounded text-slate-300 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Check-in, Check-out, Wi-Fi, Dining & Policies */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#1E2636]">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Check-In Rules
              </label>
              <input
                type="text"
                value={hotelForm.checkInTime}
                onChange={(e) => setHotelForm({ ...hotelForm, checkInTime: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                Check-Out Rules
              </label>
              <input
                type="text"
                value={hotelForm.checkOutTime}
                onChange={(e) => setHotelForm({ ...hotelForm, checkOutTime: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Guest Wi-Fi Credentials
            </label>
            <input
              type="text"
              value={hotelForm.wifiInfo}
              onChange={(e) => setHotelForm({ ...hotelForm, wifiInfo: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Breakfast, Restaurant & Room Service
            </label>
            <textarea
              rows={2}
              value={hotelForm.diningInfo}
              onChange={(e) => setHotelForm({ ...hotelForm, diningInfo: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Spa, Pool, Parking & Airport Shuttle
            </label>
            <textarea
              rows={2}
              value={hotelForm.amenitiesInfo}
              onChange={(e) => setHotelForm({ ...hotelForm, amenitiesInfo: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Cancellation, Pet & Smoking Policies
            </label>
            <textarea
              rows={2}
              value={hotelForm.policiesInfo}
              onChange={(e) => setHotelForm({ ...hotelForm, policiesInfo: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
            />
          </div>

          <div>
            <label className="block text-[11px] font-mono text-slate-400 mb-1">
              Extra Hotel FAQs / Concierge Notes
            </label>
            <textarea
              rows={2}
              value={hotelForm.extraNotes}
              onChange={(e) => setHotelForm({ ...hotelForm, extraNotes: e.target.value })}
              placeholder="Add tours, local tips, conference rooms, or special packages..."
              className="w-full px-2.5 py-1.5 text-xs bg-[#07090E] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-[11px] font-mono text-slate-400">
              {hasVectorEmbeddings ? 'Vector Embeddings Ready' : 'Local + Neural Ready'}
            </span>
            <button
              type="submit"
              disabled={isIndexing}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 rounded transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isIndexing ? 'Training AI...' : 'Save & Train AI on Hotel'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Quick Profile Templates */}
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Templates</div>
            <div className="grid grid-cols-3 gap-2">
              {BUSINESS_PROFILES.map((prof) => {
                const active = activeProfile.id === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => onSelectPresetProfile(prof.id)}
                    className={`text-left px-2.5 py-2 rounded border transition-colors ${
                      active
                        ? 'bg-cyan-500/12 border-cyan-500/60 text-slate-100'
                        : 'bg-[#07090E] border-[#1E2636] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{prof.companyName}</div>
                    <div className="text-[10px] text-slate-400 capitalize mt-0.5">
                      {prof.industry}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 bg-[#07090E] border border-[#1E2636] rounded p-3">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={activeProfile.companyName}
                onChange={(e) =>
                  onUpdateDocument(
                    e.target.value,
                    activeProfile.receptionistTitle,
                    activeProfile.rawDocument
                  )
                }
                placeholder="Hotel / Business Name"
                className="px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
              <input
                type="text"
                value={activeProfile.receptionistTitle}
                onChange={(e) =>
                  onUpdateDocument(
                    activeProfile.companyName,
                    e.target.value,
                    activeProfile.rawDocument
                  )
                }
                placeholder="Role Title"
                className="px-2.5 py-1.5 text-xs bg-[#0B0E17] border border-[#1E2636] rounded text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <textarea
              rows={8}
              value={activeProfile.rawDocument}
              onChange={(e) =>
                onUpdateDocument(
                  activeProfile.companyName,
                  activeProfile.receptionistTitle,
                  e.target.value
                )
              }
              placeholder="Paste hotel handbook, room rates, hours, or policies separated by blank lines..."
              className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B0E17] border border-[#1E2636] rounded text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
            />
            <button
              type="button"
              disabled={isIndexing}
              onClick={() => void onIndexEmbeddings()}
              className="self-end flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isIndexing ? 'Indexing...' : 'Re-Index Vector Knowledge'}</span>
            </button>
          </div>

          {/* Live Retrieved Context Chunks */}
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">
              Last Retrieved Knowledge Chunks
            </div>
            {lastRetrieved.length === 0 ? (
              <div className="p-3 bg-[#07090E] border border-[#1E2636] rounded text-xs text-slate-500">
                Ask a guest question to see which trained hotel sections were matched.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {lastRetrieved.map((item) => (
                  <div
                    key={item.chunk.id}
                    className="p-3 bg-[#07090E] border border-[#1E2636] rounded"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                      <span className="text-cyan-300">{item.chunk.title}</span>
                      <span className="text-slate-400 tabular-nums">
                        Score {(item.score * 100).toFixed(0)}%
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                      {item.chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
