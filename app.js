import { LapAudio } from "./audio.js";
import { arrangement, initialPatterns, initialThrottle, lapSteps, lapStep, phaseAt, phaseNames, sectionStarts, throttleAt } from "./score.js";
import { variationState } from "./variations.js";
import { NavigatorMap } from "./map.js";

const $ = id => document.getElementById(id);
const audio = new LapAudio();
const map = new NavigatorMap($("map"));
const transport = $("transport");
const meter = document.querySelector(".speedometer");
const storageKey = "race-club-v4";
const stepDuration = 60 / 126 / 4;
const defaultEffects = [80, 16, 29];

function readSettings() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || {}; }
  catch { return {}; }
}

const saved = readSettings();
const variations = variationState(phaseNames, saved.variations);
const effects = defaultEffects.map((fallback, index) => {
  const value = saved.effects?.[index];
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;
});
const pending = new Map();
let playing = false, starting = false, clock = 0, nextStep = 0, timer, frame;
let speed = 0, lastFrame = 0, distance = 0;
let lastControls = "";

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      effects, variations: { base: variations.base, takes: variations.takes }
    }));
  } catch { /* Playback is independent of browser storage. */ }
}

function patchAt(step) {
  const phase = phaseAt(step);
  return variations.at(phase, lapStep(step) - sectionStarts[phase]);
}

function currentStep() {
  return playing ? Math.max(0, (audio.context.currentTime - clock) / stepDuration) : 0;
}

const parts = [
  { title: "Bass", voice: 1, names: ["Saw", "Sub", "Octave"], order: [2, 1, 0] },
  { title: "Lead", voice: 2, names: ["Triangle", "High Sine", "Fifths"], order: [0, 1, 2] },
  { title: "Chords", voice: 3, names: ["Keys", "Pad", "Arp"], order: [1, 0, 2] },
  { title: "Drums", voice: 0, names: ["Standard", "Click", "Offbeat"], order: [1, 2, 0] }
];

const buttons = parts.flatMap(part => {
  const group = document.createElement("div");
  group.className = "part";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", part.title);
  const items = part.order.map(variant => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = part.names[variant];
    button.addEventListener("click", () => {
      if (playing) pending.set(part.voice, variant);
      else {
        for (const row of variations.base) row[part.voice] = variant;
        save();
      }
      paintControls();
    });
    group.append(button);
    return { button, voice: part.voice, variant };
  });
  const title = document.createElement("span");
  title.className = "part-name";
  title.textContent = part.title;
  group.append(title);
  $("parts").append(group);
  return items;
});

function paintControls() {
  const chosen = patchAt(currentStep());
  const count = chosen.filter((variant, voice) => (pending.get(voice) ?? variant) !== 0).length;
  const signature = chosen.join("") + JSON.stringify([...pending]) + count;
  if (signature === lastControls) return;
  lastControls = signature;
  for (const { button, voice, variant } of buttons) {
    button.setAttribute("aria-pressed", chosen[voice] === variant);
    button.dataset.pending = pending.get(voice) === variant;
  }
  $("take-count").textContent = count;
  $("clear").disabled = count === 0;
}

$("clear").addEventListener("click", () => {
  for (const defaults of variations.base) defaults.fill(0);
  for (const phase of variations.takes) {
    for (const take of phase) for (const step of Object.keys(take)) delete take[step];
  }
  pending.clear();
  paintControls();
  save();
});

document.querySelectorAll(".knob input").forEach((input, index) => {
  const label = input.parentElement;
  const output = label.querySelector("output");
  const name = input.getAttribute("aria-label");
  let drag;
  function show() {
    input.value = effects[index];
    output.textContent = name + " " + effects[index] + "%";
    label.style.setProperty("--angle", (effects[index] - defaultEffects[index]) * 2.45 + "deg");
  }
  function change(value) {
    effects[index] = Math.round(Math.max(0, Math.min(100, value)));
    audio.setEffects(effects);
    show();
    save();
  }
  show();
  input.addEventListener("input", () => change(Number(input.value)));
  input.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    input.focus({ preventScroll: true });
    input.setPointerCapture(event.pointerId);
    drag = { y: event.clientY, value: effects[index] };
  });
  input.addEventListener("pointermove", event => {
    if (drag) change(drag.value + (drag.y - event.clientY) * .8);
  });
  input.addEventListener("lostpointercapture", () => { drag = null; });
});

for (let value = 0; value <= 240; value += 40) {
  const radians = (value / 240 * 274 - 137) * Math.PI / 180;
  const mark = document.createElement("span");
  mark.className = "tick-number";
  mark.style.left = 50 + Math.sin(radians) * 35 + "%";
  mark.style.top = 50 - Math.cos(radians) * 35 + "%";
  mark.textContent = value;
  $("ticks").append(mark);
}

function schedule() {
  const now = audio.context.currentTime;
  nextStep = Math.max(nextStep, Math.ceil((now - clock - .065) / stepDuration), 0);
  while (clock + nextStep * stepDuration < now + .11) {
    if (nextStep % 4 === 0 && pending.size) {
      const phase = phaseAt(nextStep);
      const tick = lapStep(nextStep) - sectionStarts[phase];
      for (const [voice, variant] of pending) variations.takes[phase][voice][tick] = variant;
      pending.clear();
      save();
    }
    audio.schedule(nextStep, Math.max(now, clock + nextStep * stepDuration), stepDuration, initialPatterns, initialThrottle, 0, patchAt(nextStep));
    nextStep++;
  }
}

function paint(now) {
  const dt = lastFrame ? Math.min(.045, (now - lastFrame) / 1000) : 0;
  lastFrame = now;
  const step = currentStep();
  const bar = arrangement(Math.floor(step), initialPatterns);
  const gas = throttleAt(lapStep(step) / lapSteps, initialThrottle);
  const beat = Math.exp(-(step % 4) * .83);
  const patch = patchAt(step).reduce((code, value) => code * 3 + value, 0);
  const target = playing ? 42 + 150 * gas + 28 * bar.accent + 13 * beat + (patch % 8) : 0;
  speed += (target - speed) * (1 - Math.exp(-dt * 4));
  const display = Math.min(240, Math.round(speed));
  meter.style.setProperty("--needle", (-137 + speed / 240 * 274) + "deg");
  if ($("speed").textContent !== String(display)) {
    $("speed").textContent = display;
    meter.setAttribute("aria-valuenow", display);
  }
  if (playing) {
    distance += speed * dt * .86;
    map.advance(distance, { root: bar.bassNote, energy: (gas + bar.accent) / 2, patch });
    map.draw();
    paintControls();
  }
  if (playing || display > 0) frame = requestAnimationFrame(paint);
}

async function toggle() {
  if (starting) return;
  if (playing) {
    playing = false;
    clearInterval(timer);
    audio.stop();
    pending.clear();
    paintControls();
  } else {
    starting = true;
    try {
      $("error").hidden = true;
      audio.setEffects(effects);
      await audio.resume();
      map.reset();
      distance = 0;
      clock = audio.context.currentTime + .06;
      nextStep = 0;
      playing = true;
      schedule();
      timer = setInterval(schedule, 25);
      cancelAnimationFrame(frame);
      lastFrame = 0;
      frame = requestAnimationFrame(paint);
    } catch (error) {
      $("error").textContent = error.message || "Audio could not start.";
      $("error").hidden = false;
    } finally { starting = false; }
  }
  transport.textContent = playing ? "Stop" : "Start";
  transport.setAttribute("aria-pressed", playing);
}

transport.addEventListener("click", toggle);
document.addEventListener("keydown", event => {
  if (event.code === "Space" && event.target === document.body && !event.repeat) {
    event.preventDefault();
    toggle();
  }
});
paintControls();
map.draw();
