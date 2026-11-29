/**
 * Web Audio API ベースの管楽器マルチトラック再生エンジン
 */
import { INSTRUMENTS } from './instruments.js';
import { midiToFreq } from './musicTheory.js';

export class WindAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isPlaying = false;
    this.loop = true;
    this.arrangement = null;
    this.currentBeat = 0;
    this.startTime = 0;
    this.scheduledUpToBeat = -1;
    this.timerId = null;
    this.rafId = null;
    this.onBeatUpdate = null;
    this.onStop = null;
    this.activeNodes = new Set();
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.7;

      // 軽いコンプレッサーで音割れ防止
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setArrangement(arrangement) {
    this.arrangement = arrangement;
  }

  play(fromBeat = 0) {
    if (!this.arrangement) return;
    this.stop(false);
    this.ensureContext();

    this.isPlaying = true;
    this.currentBeat = fromBeat;
    const secPerBeat = 60 / this.arrangement.bpm;
    this.startTime = this.ctx.currentTime - fromBeat * secPerBeat;
    this.scheduledUpToBeat = fromBeat - 0.001;

    this.timerId = setInterval(() => this.scheduleAhead(), 50);
    this.scheduleAhead();
    this.updatePlayheadLoop();
  }

  stop(resetBeat = true) {
    this.isPlaying = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const node of this.activeNodes) {
      try { node.stop(); } catch (_) {}
      try { node.disconnect(); } catch (_) {}
    }
    this.activeNodes.clear();

    if (resetBeat) {
      this.currentBeat = 0;
      if (this.onBeatUpdate) this.onBeatUpdate(0);
    }
    if (this.onStop) this.onStop();
  }

  scheduleAhead() {
    if (!this.isPlaying || !this.arrangement || !this.ctx) return;
    const arr = this.arrangement;
    const secPerBeat = 60 / arr.bpm;
    const now = this.ctx.currentTime;
    const currentBeatNow = (now - this.startTime) / secPerBeat;
    const lookAheadBeats = 0.35 / secPerBeat;
    const windowEnd = currentBeatNow + lookAheadBeats;

    if (currentBeatNow >= arr.totalBeats) {
      if (this.loop) {
        this.startTime = now;
        this.scheduledUpToBeat = -0.001;
        return;
      } else {
        this.stop(true);
        return;
      }
    }

    const hasSolo = arr.tracks.some(t => t.solo);

    for (const track of arr.tracks) {
      const audible = hasSolo ? track.solo : !track.muted;
      if (!audible) continue;

      const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
      for (const note of track.notes) {
        if (note.startBeat > this.scheduledUpToBeat && note.startBeat <= windowEnd && note.startBeat < arr.totalBeats) {
          const noteTime = this.startTime + note.startBeat * secPerBeat;
          const durSec = Math.max(0.05, note.duration * secPerBeat);
          const gainVal = (note.velocity ?? 0.8) * (track.volume ?? 0.8) * 0.24;
          this.triggerWindNote(inst, note.midi, Math.max(now, noteTime), durSec, gainVal);
        }
      }
    }

    this.scheduledUpToBeat = windowEnd;
  }

  triggerWindNote(inst, midi, startTime, duration, volume) {
    const ctx = this.ctx;
    const synth = inst.synth;
    const freq = midiToFreq(midi);

    const osc = ctx.createOscillator();
    osc.type = synth.wave || 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);

    // 管楽器らしいビブラート（少し遅れてかかる）
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(synth.vibratoRate || 5, startTime);
    lfoGain.gain.setValueAtTime(0, startTime);
    lfoGain.gain.linearRampToValueAtTime(synth.vibratoDepth || 3, startTime + Math.min(0.25, duration * 0.6));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.detune);

    // 温かみのあるローパスフィルター（吹き始めで少し開く）
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseFreq = synth.filterFreq || 2000;
    filter.frequency.setValueAtTime(baseFreq * 0.6, startTime);
    filter.frequency.linearRampToValueAtTime(baseFreq * 1.15, startTime + Math.min(0.06, duration * 0.3));
    filter.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, startTime + duration);
    filter.Q.value = 1.2;

    // ADSRエンベロープ
    const env = ctx.createGain();
    const attack = Math.min(synth.attack || 0.04, duration * 0.35);
    const release = Math.min(synth.release || 0.12, 0.2);
    const sustainLevel = Math.max(0.01, volume * (synth.sustain || 0.8));

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(volume, startTime + attack);
    env.gain.linearRampToValueAtTime(sustainLevel, startTime + Math.max(attack + 0.02, duration - 0.02));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(startTime);
    lfo.start(startTime);
    const stopAt = startTime + duration + release + 0.02;
    osc.stop(stopAt);
    lfo.stop(stopAt);

    this.activeNodes.add(osc);
    this.activeNodes.add(lfo);
    osc.onended = () => {
      this.activeNodes.delete(osc);
      this.activeNodes.delete(lfo);
    };
  }

  updatePlayheadLoop() {
    if (!this.isPlaying || !this.arrangement || !this.ctx) return;
    const secPerBeat = 60 / this.arrangement.bpm;
    const beat = (this.ctx.currentTime - this.startTime) / secPerBeat;
    this.currentBeat = Math.max(0, Math.min(this.arrangement.totalBeats, beat));
    if (this.onBeatUpdate) this.onBeatUpdate(this.currentBeat);
    this.rafId = requestAnimationFrame(() => this.updatePlayheadLoop());
  }
}
