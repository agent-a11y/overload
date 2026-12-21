let context: AudioContext | null = null;

/**
 * Must run inside a tap. iOS keeps audio locked until then, and may suspend it again
 * whenever the phone locks, so the workout screen calls this on every tap.
 */
export function unlockAudio(): void {
  try {
    // "transient" plays over your music and does not stop it. The side switch still mutes it.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'transient') session.type = 'transient';
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume().catch(() => {});
  } catch {
    // No audio on this device. The timer still flashes.
  }
}

/** Three short beeps, the last one higher. */
export function playTone(): void {
  if (!context) return;
  const start = context.currentTime + 0.02;
  [880, 880, 1320].forEach((frequency, i) => {
    const at = start + i * 0.2;
    const length = i === 2 ? 0.32 : 0.12;
    const osc = context!.createOscillator();
    const gain = context!.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(context!.destination);
    osc.start(at);
    osc.stop(at + length + 0.02);
  });
}
