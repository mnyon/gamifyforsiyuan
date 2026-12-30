// Audio and scheduled effects share a view lifetime, including chest sounds.
export class FeedbackResources {
  private readonly effectTimers = new Set<number>();
  audio?: AudioContext;
  private lastSound = 0;
  async unlockSound() {
    try {
      const Audio =
        globalThis.AudioContext ||
        (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Audio) {
        this.audio ||= new Audio();
        if (this.audio.state === 'suspended') await this.audio.resume();
      }
    } catch {
      /* Audio is optional. */
    }
  }
  chime(celebrate: boolean, enabled: boolean) {
    if (
      !enabled ||
      !this.audio ||
      this.audio.state !== 'running' ||
      Date.now() - (this.lastSound || 0) < 350
    )
      return;
    this.lastSound = Date.now();
    (celebrate ? [659.25, 830.61, 987.77, 1318.51] : [880, 1318.51]).forEach((frequency, i) => {
      const start = this.audio!.currentTime + i * 0.065,
        oscillator = this.audio!.createOscillator(),
        gain = this.audio!.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.32);
      oscillator.connect(gain);
      gain.connect(this.audio!.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.35);
    });
    if (celebrate)
      [1568, 2093, 2637].forEach((frequency, i) => {
        const start = this.audio!.currentTime + 0.42 + i * 0.09;
        const tone = this.audio!.createOscillator(),
          gain = this.audio!.createGain();
        tone.type = 'triangle';
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        tone.connect(gain);
        gain.connect(this.audio!.destination);
        tone.start(start);
        tone.stop(start + 0.18);
      });
  }
  later(callback: () => void, delay: number) {
    const timer = window.setTimeout(() => {
      this.effectTimers.delete(timer);
      callback();
    }, delay);
    this.effectTimers.add(timer);
    return timer;
  }

  destroy() {
    for (const timer of this.effectTimers) clearTimeout(timer);
    this.audio?.close();
  }
}
