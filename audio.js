import { arrangement, lapStep, lapSteps, throttleAt } from "./score.js";

const midiHz = (note) => 440 * 2 ** ((note - 69) / 12);

export class LapAudio {
  constructor() {
    this.context = null;
    this.mix = null;
    this.volume = .74;
    this.muted = [false, false, false, false];
  }

  async resume() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error("В этом браузере нет поддержки Web Audio.");
    this.context ??= new Audio();
    await this.context.resume();
    this.noise ??= this.createNoise();
    this.buildMix();
  }

  createNoise() {
    const audio = this.context;
    const buffer = audio.createBuffer(1, audio.sampleRate / 4, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
    return buffer;
  }

  buildMix() {
    const audio = this.context;
    const master = audio.createGain();
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -13;
    limiter.ratio.value = 6;
    master.gain.value = this.volume * .75;
    const color = audio.createBiquadFilter();
    color.type = "lowpass";
    color.frequency.value = 14000;
    const drive = audio.createWaveShaper();
    drive.oversample = "2x";
    const dryDrive = audio.createGain(), wetDrive = audio.createGain();
    drive.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i/1024-1)*5)*.49);
    master.connect(dryDrive).connect(color);
    master.connect(drive).connect(wetDrive).connect(color);
    color.connect(limiter).connect(audio.destination);

    const voices = this.muted.map((muted) => {
      const gain = audio.createGain();
      gain.gain.value = muted ? 0 : 1;
      gain.connect(master);
      return gain;
    });

    const bassFilter = audio.createBiquadFilter();
    bassFilter.type = "lowpass";
    bassFilter.frequency.value = 500;
    bassFilter.Q.value = 1.15;
    bassFilter.connect(voices[1]);

    const leadFilter = audio.createBiquadFilter();
    leadFilter.type = "lowpass";
    leadFilter.frequency.value = 1700;
    leadFilter.Q.value = 1.9;
    leadFilter.connect(voices[2]);

    const delay = audio.createDelay();
    delay.delayTime.value = .29;
    const feedback = audio.createGain();
    feedback.gain.value = .28;
    const wet = audio.createGain();
    wet.gain.value = .26;
    leadFilter.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(voices[2]);
    this.mix = { master, limiter, voices, bassFilter, leadFilter, delay, feedback, wet, dryDrive, wetDrive, color };
    if (this.effects) this.setEffects(this.effects);
  }

  setEffects(values) {

    this.effects = [...values];
    if (!this.mix) return;
    const [filter, drive, echo] = values.map(v => v / 100);
    const now = this.context.currentTime;
    this.mix.color.frequency.setTargetAtTime(240 * 76 ** filter, now, .095);
    this.mix.wet.gain.setTargetAtTime(echo * .8, now, .09);
    this.mix.feedback.gain.setTargetAtTime(.12 + echo * .55, now, .09);
    this.mix.dryDrive.gain.setTargetAtTime(1-drive,now,.12);
    this.mix.wetDrive.gain.setTargetAtTime(drive,now,.12);
  }

  stop() {
    if (!this.mix) return;
    const { master, limiter, feedback } = this.mix;
    const now = this.context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0, now, .009);
    this.mix = null;
    setTimeout(() => {
      feedback.disconnect();
      master.disconnect();
      limiter.disconnect();
    }, 100);
  }

  setVolume(volume) {
    this.volume = volume;
    this.mix?.master.gain.setTargetAtTime(volume * .75, this.context.currentTime, .02);
  }

  setMute(index, mute) {
    this.muted[index] = mute;
    this.mix?.voices[index].gain.setTargetAtTime(mute ? 0 : 1, this.context.currentTime, .015);
  }

  tone(output, time, note, type, duration, level, attack = .009, bend = 0) {
    const audio = this.context;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const pitch = midiHz(note);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(pitch * 2 ** (bend / 12), time);
    if (bend) oscillator.frequency.exponentialRampToValueAtTime(pitch, time + .035);
    gain.gain.setValueAtTime(.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    oscillator.connect(gain).connect(output);
    oscillator.start(time);
    oscillator.stop(time + duration + .01);
  }

  kick(time, level) {
    const output = this.mix.voices[0];
    const audio = this.context;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.setValueAtTime(148, time);
    oscillator.frequency.exponentialRampToValueAtTime(45, time + .11);
    gain.gain.setValueAtTime(.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + .004);
    gain.gain.exponentialRampToValueAtTime(.0001, time + .23);
    oscillator.connect(gain).connect(output);
    oscillator.start(time);
    oscillator.stop(time + .24);
  }

  noiseHit(time, duration, frequency, level, type = "highpass") {
    const audio = this.context;
    const sample = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    sample.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    sample.connect(filter).connect(gain).connect(this.mix.voices[0]);
    sample.start(time);
    sample.stop(time + duration + .01);
  }

  schedule(stepNumber, time, stepDuration, patterns, throttle, transpose, patch, weight = 1, automate = true) {
    const event = arrangement(stepNumber, patterns);
    const gas = throttleAt(lapStep(stepNumber) / lapSteps, throttle);
    const { phase, step } = event;
    const accent = event.accent * weight;
    if (accent <= .001) return;
    if (automate) {
    this.mix.bassFilter.frequency.setTargetAtTime(135 + 2550 * gas ** 2, time, .048);
    this.mix.leadFilter.frequency.setTargetAtTime(490 + 5400 * gas ** 2, time, .052);
    this.mix.delay.delayTime.setTargetAtTime(stepDuration * 3, time, .18);

    }
    const [kit, bass, lead, pad] = patch;
    if (event.chord) {
      const duration = stepDuration * event.chordLength;
      for (const [index,note] of event.chordNotes.entries()) {
        this.tone(this.mix.voices[3], time + (pad===2 ? index*stepDuration*.5 : 0), note + transpose + (pad===1 && index===0 ? 12 : 0), pad===1 ? "sine" : "triangle", duration*(pad===1?1.8:1), .065 * accent, Math.min(pad===1?.26:.10, duration / 3));
      }
    }

    if (event.percussion) {
      if (kit===1 && step%4===0) this.tone(this.mix.voices[0],time,78,"square",.038,.12*accent);
      if (kit===2) this.noiseHit(time + stepDuration*.55,.042,5200,.19*accent);
      if (step === 0 || step === 8 || (phase === 4 && step === 11)) {
        this.kick(time, .74 * accent);
      } else if (step === 4 || step === 12) {
        this.noiseHit(time, .117, 1620, .29 * accent, "bandpass");
        this.tone(this.mix.voices[0], time, 43, "triangle", .08, .12 * accent);
      } else {
        this.noiseHit(time, step === 14 ? .105 : .051, event.braking ? 3900 : 6700, .19 * accent);
      }
    }

    if (event.bass) {
      this.tone(this.mix.bassFilter, time, transpose + event.bassNote + (bass===2 && step%4 ? 12 : 0), ["sawtooth","sine","square"][bass], stepDuration * [1.58,2.7,.86][bass], .38 * accent, .012, 2.5 * (1 - gas));
      this.tone(this.mix.bassFilter, time, transpose + event.bassNote - 12, "sine", stepDuration * 1.32, .19 * accent);
    }

    if (event.lead) {
      const length = stepDuration * (phase === 2 || phase === 5 ? 3.2 : 1.7);
      this.tone(this.mix.leadFilter, time, transpose + event.leadNote + (lead===1?12:0), ["triangle","sine","sawtooth"][lead], length * [1,1.8,.66][lead], .22 * accent, .016, phase === 4 ? -2 : 0);
      if (lead===2) this.tone(this.mix.leadFilter,time+stepDuration*.5,transpose+event.leadNote+7,"triangle",length*.54,.12*accent);
      if (phase === 4) this.tone(this.mix.leadFilter, time, transpose + event.leadNote + 7, "square", length, .063, .024);
    }
  }
}
