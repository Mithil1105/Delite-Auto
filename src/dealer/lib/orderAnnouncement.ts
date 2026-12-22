export type OrderAlertKind = "accepted" | "rejected" | "progress";

let audioContext: AudioContext | null = null;
let speechTimer: ReturnType<typeof setTimeout> | undefined;
let activeUtterance: SpeechSynthesisUtterance | null = null;

/** Call from a user gesture (the account sound toggle) so later realtime alerts can play audio. */
export function unlockOrderAnnouncement() {
  try {
    audioContext ??= new AudioContext();
    if (audioContext.state === "suspended") void audioContext.resume();
  } catch {
    // The visual alert remains available if this browser has no Web Audio support.
  }
}

function chime(kind: OrderAlertKind) {
  try {
    audioContext ??= new AudioContext();
    const ctx = audioContext;
    if (ctx.state === "suspended") void ctx.resume();
    const notes = kind === "accepted" ? [659, 784, 988] : kind === "rejected" ? [440, 349, 262] : [523, 659];
    notes.forEach((frequency, i) => {
      const start = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    // Speech and the visible alert are best-effort enhancements, never order-flow blockers.
  }
}

/** True while the browser is still waiting for a click or key press before it will play anything. */
export function orderSoundBlocked(): boolean {
  return typeof navigator !== "undefined" && navigator.userActivation?.hasBeenActive === false;
}

/** Stops waiting for the first click, when an alert is holding for it. */
let stopWaiting: (() => void) | undefined;

export function stopOrderAnnouncement() {
  stopWaiting?.();
  stopWaiting = undefined;
  clearTimeout(speechTimer);
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

export function announceOrder(kind: OrderAlertKind, spokenMessage: string) {
  stopOrderAnnouncement();
  if (orderSoundBlocked()) {
    // An alert nobody could hear is played on the first click or key press instead.
    const play = () => announceOrder(kind, spokenMessage);
    window.addEventListener("pointerup", play);
    window.addEventListener("keydown", play);
    stopWaiting = () => {
      window.removeEventListener("pointerup", play);
      window.removeEventListener("keydown", play);
    };
    return;
  }
  chime(kind);
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(spokenMessage);
  // Pick a real English voice (Indian English first) so the words are never silently dropped
  // when the browser has no voice for the requested language.
  const voices = synth.getVoices?.() ?? [];
  const voice = voices.find((v) => v.lang === "en-IN") ?? voices.find((v) => v.lang.toLowerCase().startsWith("en"));
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? "en-IN";
  utterance.volume = 1;
  utterance.rate = 0.95;
  activeUtterance = utterance; // held so the browser cannot discard it before it is spoken
  speechTimer = setTimeout(() => {
    synth.resume?.(); // a paused queue would swallow the words
    synth.speak(activeUtterance ?? utterance);
  }, 420); // after the chime
}
