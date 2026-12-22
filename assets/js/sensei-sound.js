// R18 sound design: WebAudio-synthesized cues only, no audio files.
// Lazy-loaded by the game/projector so the guest join payload stays small.
// Sound unlocks on the first user gesture; mute persists per device.
const KEY = 'senseiSoundMuted';
let ctx = null;
let master = null;

export function soundMuted() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setSoundMuted(muted) {
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* private mode */ }
  if (master) master.gain.value = muted ? 0 : 0.5;
  if (muted) stopBedTimer();
  else if (bedWanted) startBed(bedWanted);
}

// Call from a user gesture (join/start/answer tap) to unlock audio.
export function unlockSound() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  ctx = new AudioCtor();
  master = ctx.createGain();
  master.gain.value = soundMuted() ? 0 : 0.5;
  master.connect(ctx.destination);
  if (bedWanted && !soundMuted()) startBed(bedWanted);
}

function tone(freq, { at = 0, dur = 0.15, type = 'sine', gain = 0.5, slide = 0 } = {}) {
  if (!ctx || soundMuted()) return;
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + dur);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(amp).connect(master);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function noise({ at = 0, dur = 0.3, gain = 0.25, from = 400, to = 2400 } = {}) {
  if (!ctx || soundMuted()) return;
  const start = ctx.currentTime + at;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.1;
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + dur * 0.35);
  amp.gain.exponentialRampToValueAtTime(0.001, start + dur);
  source.connect(filter).connect(amp).connect(master);
  source.start(start);
}

const CUES = {
  // Someone joined the lobby (host/projector).
  pop: () => tone(620, { dur: 0.12, type: 'triangle', gain: 0.45, slide: 420 }),
  // Get-ready countdown beeps; 'go' is the higher final beep.
  tick: () => tone(440, { dur: 0.1, type: 'square', gain: 0.16 }),
  go: () => tone(880, { dur: 0.28, type: 'square', gain: 0.2 }),
  // Options appear.
  whoosh: () => noise({ dur: 0.32, gain: 0.22 }),
  // Answer locked in.
  lock: () => { tone(520, { dur: 0.09, type: 'triangle', gain: 0.4 }); tone(780, { at: 0.07, dur: 0.12, type: 'triangle', gain: 0.4 }); },
  // Layered per sound-design playbook: body (arp) + texture (noise
  // sparkle) + low thump, not one flat beep.
  correct: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, { at: i * 0.09, dur: 0.22, type: 'triangle', gain: 0.42 }));
    noise({ at: 0.18, dur: 0.35, gain: 0.1, from: 2400, to: 5200 });
    tone(131, { dur: 0.3, type: 'sine', gain: 0.3 });
  },
  wrong: () => tone(220, { dur: 0.35, type: 'sawtooth', gain: 0.18, slide: -90 }),
  // Leaderboard moment sting.
  sting: () => { noise({ dur: 0.45, gain: 0.18, from: 300, to: 3200 }); [392, 523, 659].forEach((f, i) => tone(f, { at: 0.12 + i * 0.1, dur: 0.3, type: 'triangle', gain: 0.4 })); },
  // Podium step reveal; fanfare for the winner.
  drum: () => { for (let i = 0; i < 8; i++) noise({ at: i * 0.07, dur: 0.05, gain: 0.14 + i * 0.02, from: 900, to: 900 }); },
  // Riser into the hit: noise sweep builds, fanfare + bass land together.
  fanfare: () => {
    noise({ dur: 0.55, gain: 0.14, from: 400, to: 4200 });
    [523, 523, 523, 659, 784, 1047].forEach((f, i) =>
      tone(f, { at: 0.35 + i * 0.13, dur: i === 5 ? 0.7 : 0.2, type: 'triangle', gain: 0.48 }));
    tone(98, { at: 0.35, dur: 0.8, type: 'sine', gain: 0.34 });
  },
  // PR2: host hears the reveal land too (class-correct-rate sting).
  hostReveal: () => { noise({ dur: 0.4, gain: 0.16, from: 500, to: 3000 }); [440, 554, 659].forEach((f, i) => tone(f, { at: 0.1 + i * 0.09, dur: 0.26, type: 'triangle', gain: 0.36 })); },
  // PR2: soft whoosh as the reading beat opens.
  reading: () => noise({ dur: 0.5, gain: 0.1, from: 300, to: 1400 })
};

// PR2 sound bed: a quiet synthesized loop under lobby / answer phases so
// the class shares a pulse between beats. Original patterns, no files.
// Gesture-unlocked via unlockSound(); mute persists and stops the loop.
let bedWanted = null;
let bedTimer = null;
let bedStep = 0;
const BEDS = {
  // Lobby: gentle major arpeggio + soft bass every bar.
  lobby: { every: 420, notes: [392, 494, 587, 494, 440, 523, 659, 523], bass: 196, gain: 0.09 },
  // Answer: two-note heartbeat pulse, a little faster, lower.
  answer: { every: 300, notes: [330, 330, 392, 330, 294, 294, 349, 294], bass: 165, gain: 0.08 }
};
function stopBedTimer() {
  if (bedTimer) { clearInterval(bedTimer); bedTimer = null; }
}
export function startBed(name) {
  bedWanted = BEDS[name] ? name : null;
  stopBedTimer();
  if (!bedWanted || !ctx || soundMuted()) return;
  const bed = BEDS[bedWanted];
  bedStep = 0;
  const playStep = () => {
    if (!ctx || soundMuted()) return;
    const note = bed.notes[bedStep % bed.notes.length];
    tone(note, { dur: 0.34, type: 'triangle', gain: bed.gain });
    if (bedStep % 4 === 0) tone(bed.bass, { dur: 0.7, type: 'sine', gain: bed.gain * 1.1 });
    bedStep++;
  };
  playStep();
  bedTimer = setInterval(playStep, bed.every);
}
export function stopBed() {
  bedWanted = null;
  stopBedTimer();
}

export function cue(name) {
  try { CUES[name]?.(); } catch { /* audio is decoration, never break the game */ }
}
