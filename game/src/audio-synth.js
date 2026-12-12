// Procedural WebAudio sound effects synthesizer (zero external audio files).

export function createAudioSynth() {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.12, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst(duration, bandFreq, gainPeak = 0.09, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const frames = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buffer = ac.createBuffer(1, frames, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(bandFreq, now);
    filter.Q.setValueAtTime(1.6, now);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(now);
  }

  return {
    get muted() {
      return muted;
    },
    setMuted(flag) {
      muted = Boolean(flag);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    playStep() {
      tone(190, 130, 0.06, 'triangle', 0.05);
    },
    playMudStep() {
      noiseBurst(0.11, 340, 0.08);
      tone(125, 78, 0.09, 'sine', 0.06);
    },
    playSplash(intensity = 0.8) {
      noiseBurst(0.16, 980, 0.1 * intensity);
      tone(340, 520, 0.11, 'sine', 0.05 * intensity);
    },
    playSluice(flooded) {
      // Heavy bronze lever clunk + water rush surge or drain rumble.
      tone(150, 72, 0.12, 'sawtooth', 0.11);
      tone(320, 210, 0.09, 'square', 0.06, 0.04);
      if (flooded) {
        noiseBurst(0.42, 720, 0.14, 0.06);
        tone(220, 480, 0.34, 'sine', 0.08, 0.08);
      } else {
        noiseBurst(0.36, 360, 0.12, 0.06);
        tone(380, 150, 0.3, 'sine', 0.08, 0.08);
      }
    },
    playPearl(count = 1) {
      const base = 523.25 * (1 + (count - 1) * 0.12);
      tone(base, base * 1.01, 0.16, 'sine', 0.11, 0);
      tone(base * 1.25, base * 1.26, 0.2, 'triangle', 0.1, 0.07);
      tone(base * 1.5, base * 1.52, 0.28, 'sine', 0.09, 0.14);
    },
    playVent() {
      tone(320, 620, 0.1, 'sine', 0.07, 0);
      tone(440, 820, 0.12, 'sine', 0.07, 0.06);
    },
    playBlocked() {
      tone(140, 95, 0.09, 'square', 0.07);
    },
    playLowOxygen() {
      tone(280, 240, 0.12, 'sine', 0.07);
    },
    playWashback() {
      noiseBurst(0.38, 600, 0.15);
      tone(290, 110, 0.32, 'sawtooth', 0.09);
    },
    playVictory() {
      // Beacon hum + triumphant major fanfare sting.
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((freq, i) => {
        tone(freq, freq, 0.38, 'triangle', 0.11, i * 0.09);
        tone(freq * 0.5, freq * 0.5, 0.42, 'sine', 0.07, i * 0.09);
      });
    },
  };
}
