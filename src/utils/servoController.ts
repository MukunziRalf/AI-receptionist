import type { MovementCue, RobotExpression, ServoFrame } from '../types/companion';

export function computeServoKinematics(
  expression: RobotExpression,
  movement: MovementCue,
  isSpeaking: boolean,
  phase: number,
  expressiveness: number
): ServoFrame {
  const amp = 0.5 + (expressiveness / 100) * 0.65;

  let yawDeg = Math.sin(phase * 0.35) * 4 * amp;
  let pitchDeg = Math.cos(phase * 0.25) * 2.5 * amp;

  switch (movement) {
    case 'nod':
      pitchDeg = Math.sin(phase * 2.8) * 14 * amp;
      break;
    case 'tilt_left':
      yawDeg = -18 * amp;
      pitchDeg = 4;
      break;
    case 'tilt_right':
      yawDeg = 18 * amp;
      pitchDeg = 4;
      break;
    case 'lean_in':
      pitchDeg = 11 * amp;
      break;
    case 'bounce':
      pitchDeg = Math.abs(Math.sin(phase * 3.1)) * -12 * amp;
      break;
    case 'sway':
      yawDeg = Math.sin(phase * 1.8) * 15 * amp;
      break;
    case 'pulse':
      pitchDeg = Math.sin(phase * 2.4) * 6 * amp;
      break;
    default:
      break;
  }

  let browDeg = 0;
  switch (expression) {
    case 'happy':
    case 'excited':
      browDeg = 10 * amp;
      break;
    case 'curious':
      browDeg = 14 * amp;
      break;
    case 'empathetic':
      browDeg = -12 * amp;
      break;
    case 'thoughtful':
      browDeg = -6 * amp;
      break;
    case 'playful':
      browDeg = 8 * amp;
      break;
    default:
      browDeg = 0;
  }

  const jawPct = isSpeaking
    ? Math.round(
        Math.min(
          100,
          Math.max(12, (Math.abs(Math.sin(phase * 4.5)) * 0.65 + Math.abs(Math.cos(phase * 2.8)) * 0.35) * 95 * amp)
        )
      )
    : 0;

  return {
    yawDeg: Number(yawDeg.toFixed(1)),
    pitchDeg: Number(pitchDeg.toFixed(1)),
    jawPct,
    browDeg: Number(browDeg.toFixed(1)),
    timestamp: Date.now(),
  };
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

export class HardwareServoController {
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private encoder = new TextEncoder();

  public isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  public isConnected(): boolean {
    return this.writer !== null;
  }

  public async connect(baudRate = 115200): Promise<void> {
    const nav = navigator as unknown as {
      serial?: { requestPort: () => Promise<SerialPortLike> };
    };
    if (!nav.serial) {
      throw new Error('Web Serial API is not supported in this browser.');
    }
    const port = await nav.serial.requestPort();
    await port.open({ baudRate });
    if (port.writable) {
      this.writer = port.writable.getWriter();
    }
    this.port = port;
  }

  public async sendFrame(frame: ServoFrame): Promise<void> {
    if (!this.writer) return;
    // Compact servo packet: S:<yaw>,<pitch>,<jaw>,<brow>\n
    const packet = `S:${frame.yawDeg},${frame.pitchDeg},${frame.jawPct},${frame.browDeg}\n`;
    try {
      await this.writer.write(this.encoder.encode(packet));
    } catch {
      await this.disconnect();
    }
  }

  public async disconnect(): Promise<void> {
    try {
      if (this.writer) {
        this.writer.releaseLock();
      }
      if (this.port) {
        await this.port.close();
      }
    } catch {
      // Ignore serial close cleanup errors
    } finally {
      this.writer = null;
      this.port = null;
    }
  }
}

export const ARDUINO_SERVO_SKETCH = `// Lumen Receptionist 4-Channel Servo Receiver (115200 baud)
// Packet format from browser Web Serial: S:<yaw>,<pitch>,<jaw>,<brow>\\n
#include <Servo.h>

Servo yawServo, pitchServo, jawServo, browServo;

void setup() {
  Serial.begin(115200);
  yawServo.attach(3);
  pitchServo.attach(5);
  jawServo.attach(6);
  browServo.attach(9);
}

void loop() {
  if (Serial.available()) {
    String line = Serial.readStringUntil('\\n');
    if (line.startsWith("S:")) {
      float yaw, pitch, jaw, brow;
      if (sscanf(line.c_str() + 2, "%f,%f,%f,%f", &yaw, &pitch, &jaw, &brow) == 4) {
        yawServo.write(constrain((int)(90 + yaw), 45, 135));
        pitchServo.write(constrain((int)(90 + pitch), 60, 120));
        jawServo.write(constrain((int)map((long)jaw, 0, 100, 15, 75), 15, 75));
        browServo.write(constrain((int)(90 + brow), 65, 115));
      }
    }
  }
}`;
