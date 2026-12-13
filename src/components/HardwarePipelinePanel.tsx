import React, { useState } from 'react';
import { Check, Copy, Cpu, Plug, Unplug } from 'lucide-react';
import type { PipelineStage, PipelineTimings, ServoFrame } from '../types/companion';
import { ARDUINO_SERVO_SKETCH } from '../utils/servoController';

interface HardwarePipelinePanelProps {
  pipelineStage: PipelineStage;
  timings: PipelineTimings;
  servoFrame: ServoFrame;
  continuousLoop: boolean;
  onToggleContinuousLoop: (next: boolean) => void;
  serialSupported: boolean;
  serialConnected: boolean;
  serialError: string | null;
  onConnectSerial: () => Promise<void>;
  onDisconnectSerial: () => Promise<void>;
}

const PIPELINE_STEPS: Array<{
  id: PipelineStage;
  num: string;
  title: string;
  detail: string;
}> = [
  {
    id: 'input_stt',
    num: '01',
    title: 'Input (Speech-to-Text)',
    detail: 'Mic capture + Web Speech / local acoustic command DSP',
  },
  {
    id: 'brain_llm',
    num: '02',
    title: 'Brain (Hotel RAG + Receptionist LLM)',
    detail: 'Grounded hotel knowledge retrieval, booking & emotion tagging',
  },
  {
    id: 'voice_tts',
    num: '03',
    title: 'Voice (Text-to-Speech)',
    detail: 'Browser SpeechSynthesis or Studio Neural TTS audio',
  },
  {
    id: 'output_servo',
    num: '04',
    title: 'Output (3D Face + Viseme Lip-Sync)',
    detail: 'Synchronized 3D facial expressions, lip-sync & Web Serial',
  },
];

export const HardwarePipelinePanel: React.FC<HardwarePipelinePanelProps> = ({
  pipelineStage,
  timings,
  servoFrame,
  continuousLoop,
  onToggleContinuousLoop,
  serialSupported,
  serialConnected,
  serialError,
  onConnectSerial,
  onDisconnectSerial,
}) => {
  const [showSketch, setShowSketch] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopySketch = async () => {
    try {
      await navigator.clipboard.writeText(ARDUINO_SERVO_SKETCH);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex flex-col gap-5 p-5 overflow-y-auto h-full">
      {/* Continuous 4-Step Pipeline Flow */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-slate-200">
            Four-Step Receptionist Voice Pipeline
          </span>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={continuousLoop}
              onChange={(e) => onToggleContinuousLoop(e.target.checked)}
              className="accent-cyan-500 rounded"
            />
            <span>Hands-Free Loop</span>
          </label>
        </div>

        <div className="flex flex-col gap-2">
          {PIPELINE_STEPS.map((step) => {
            const active = pipelineStage === step.id;
            const timingVal =
              step.id === 'input_stt'
                ? timings.sttLastMs
                : step.id === 'brain_llm'
                  ? timings.llmLastMs
                  : step.id === 'voice_tts'
                    ? timings.ttsLastMs
                    : null;

            return (
              <div
                key={step.id}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded border transition-colors ${
                  active
                    ? 'bg-cyan-500/12 border-cyan-500/60 text-slate-100'
                    : 'bg-[#07090E] border-[#1E2636] text-slate-400'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-cyan-400">{step.num}.</span>
                    <span className={`text-xs font-medium ${active ? 'text-white' : 'text-slate-200'}`}>
                      {step.title}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 truncate">{step.detail}</div>
                </div>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  {active ? 'Active' : timingVal !== null ? `${timingVal} ms` : 'Ready'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Real-Time Servo Kinematic Channels */}
      <div className="pb-4 border-b border-[#1E2636]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-200">
            Synchronized Servo Signal Stream
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            {serialConnected ? 'USB Serial Streaming' : 'Virtual Kinematics'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Head Yaw (Pin 3)</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {servoFrame.yawDeg >= 0 ? `+${servoFrame.yawDeg}` : servoFrame.yawDeg}°
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Head Pitch (Pin 5)</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {servoFrame.pitchDeg >= 0 ? `+${servoFrame.pitchDeg}` : servoFrame.pitchDeg}°
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Jaw Mouth (Pin 6)</div>
            <div className="text-base font-mono font-semibold text-cyan-300 tabular-nums mt-0.5">
              {servoFrame.jawPct}%
            </div>
          </div>
          <div className="bg-[#07090E] border border-[#1E2636] rounded px-3 py-2">
            <div className="text-[11px] font-mono text-slate-400">Brow Servo (Pin 9)</div>
            <div className="text-base font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {servoFrame.browDeg >= 0 ? `+${servoFrame.browDeg}` : servoFrame.browDeg}°
            </div>
          </div>
        </div>
      </div>

      {/* Physical Hardware Controller (Web Serial API) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <span>Hardware Servo Bridge (Web Serial)</span>
          </div>
          <button
            type="button"
            onClick={() => setShowSketch((s) => !s)}
            className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
          >
            {showSketch ? 'Hide Firmware' : 'Arduino Sketch'}
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-3 leading-relaxed">
          Connect an Arduino or ESP32 via USB to drive physical neck, jaw, and brow servos at 115200 baud in real-time sync with speech output.
        </p>

        {serialError && (
          <div className="mb-3 px-3 py-2 bg-rose-500/10 border border-rose-500/40 rounded text-xs text-rose-200">
            {serialError}
          </div>
        )}

        <div className="flex items-center gap-2">
          {serialConnected ? (
            <button
              type="button"
              onClick={() => void onDisconnectSerial()}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/50 rounded transition-colors"
            >
              <Unplug className="w-3.5 h-3.5" />
              <span>Disconnect Serial Port</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!serialSupported}
              onClick={() => void onConnectSerial()}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-45 disabled:cursor-not-allowed text-cyan-300 border border-cyan-500/40 rounded transition-colors"
            >
              <Plug className="w-3.5 h-3.5" />
              <span>
                {serialSupported ? 'Connect Servo Controller (USB)' : 'Web Serial Requires Chrome / Edge'}
              </span>
            </button>
          )}
        </div>

        {showSketch && (
          <div className="mt-3 bg-[#07090E] border border-[#1E2636] rounded overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[#1E2636] text-[11px] font-mono text-slate-400">
              <span>servo_receiver.ino</span>
              <button
                type="button"
                onClick={() => void handleCopySketch()}
                className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3 text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed">
              {ARDUINO_SERVO_SKETCH}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
