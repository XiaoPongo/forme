import "client-only";

/**
 * Rest-timer cues (Phase 4, Stage 7) — optional sound and vibration when a
 * rest timer ends. Defaults are OFF (user-controlled in Settings); device
 * settings are respected (vibration only fires where `navigator.vibrate`
 * exists; sound uses a short Web Audio triple-beep created after a user
 * gesture, so autoplay policies are satisfied).
 */

let audioContext: AudioContext | null = null;

/** Prepare the audio context during a user gesture (e.g. starting a rest). */
export function primeRestCueAudio(): void {
  try {
    if (audioContext) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioContext = new Ctor();
  } catch {
    audioContext = null; // audio unsupported — cues degrade to visual only
  }
}

function beep(context: AudioContext, atSeconds: number, frequencyHz: number, durationSeconds: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.frequency.setValueAtTime(frequencyHz, context.currentTime + atSeconds);
  oscillator.type = "sine";
  gain.gain.setValueAtTime(0.0001, context.currentTime + atSeconds);
  gain.gain.exponentialRampToValueAtTime(0.18, context.currentTime + atSeconds + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + atSeconds + durationSeconds);
  oscillator.start(context.currentTime + atSeconds);
  oscillator.stop(context.currentTime + atSeconds + durationSeconds + 0.05);
}

/** Short three-beep cue. Fails silently when audio is unavailable or blocked. */
export function playRestCueSound(): void {
  try {
    if (!audioContext) return;
    if (audioContext.state === "suspended") void audioContext.resume();
    beep(audioContext, 0, 880, 0.12);
    beep(audioContext, 0.18, 880, 0.12);
    beep(audioContext, 0.36, 1175, 0.2);
  } catch (err) {
    console.error("[forme] rest cue sound failed:", err);
  }
}

/** Vibrate where supported (Android browsers; iOS Safari does not expose it). */
export function playRestCueVibration(): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate([220, 120, 220]);
    }
  } catch {
    // vibration unsupported / blocked — visual banner remains the cue
  }
}

export interface RestCueSettings {
  sound: boolean;
  vibration: boolean;
}

/** Fire the enabled cues (call when the rest timer reaches zero). */
export function fireRestCues(settings: RestCueSettings | null): void {
  if (!settings) return;
  if (settings.sound) playRestCueSound();
  if (settings.vibration) playRestCueVibration();
}
