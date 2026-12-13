// Brass ship's bell for new notifications (synthesised, no sound file needed).
let actx: AudioContext | null = null;
export function bell() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    actx = actx || new AC();
    if (actx.state === 'suspended') void actx.resume();
    const t = actx.currentTime;
    for (const [f, g, d] of [[880, 0.35, 2.4], [1760, 0.12, 1.4], [2640, 0.06, 0.9], [587, 0.15, 2.8]] as const) {
      for (const at of [0, 0.42]) {
        const o = actx.createOscillator(), v = actx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        v.gain.setValueAtTime(0.0001, t + at);
        v.gain.exponentialRampToValueAtTime(g, t + at + 0.01);
        v.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
        o.connect(v).connect(actx.destination);
        o.start(t + at); o.stop(t + at + d);
      }
    }
  } catch { /* sound blocked until the person taps the page once */ }
}
