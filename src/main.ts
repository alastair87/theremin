import "./styles.css";
import { ThereminAudio, type ThereminConfig } from "./audio";

type ThereminState = {
  audioStarted: boolean;
  muted: boolean;
  pointerInside: boolean;
  frequencyHz: number;
  volume: number;
  minFrequencyHz: number;
  maxFrequencyHz: number;
  waveform: OscillatorType;
};

type PitchRange = {
  label: string;
  minFrequencyHz: number;
  maxFrequencyHz: number;
};

const pitchRanges: Record<string, PitchRange> = {
  bass: { label: "Bass", minFrequencyHz: 55, maxFrequencyHz: 880 },
  classic: { label: "Classic", minFrequencyHz: 110, maxFrequencyHz: 1760 },
  high: { label: "High Lead", minFrequencyHz: 220, maxFrequencyHz: 3520 }
};

const state: ThereminState = {
  audioStarted: false,
  muted: false,
  pointerInside: false,
  frequencyHz: pitchRanges.classic.minFrequencyHz,
  volume: 0,
  minFrequencyHz: pitchRanges.classic.minFrequencyHz,
  maxFrequencyHz: pitchRanges.classic.maxFrequencyHz,
  waveform: "sine"
};

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("App root not found");
}

app.innerHTML = `
  <main class="shell">
    <section class="instrument" aria-labelledby="app-title">
      <div class="header">
        <div>
          <h1 id="app-title">Browser Theremin</h1>
          <p>Click Start, then move your mouse inside the box. Left and right control pitch; up and down control volume.</p>
        </div>
        <div class="status" id="status" aria-live="polite">Click Start Theremin to enable browser audio.</div>
      </div>

      <div class="toolbar" aria-label="Theremin controls">
        <button class="primary" id="startButton" type="button">Start Theremin</button>
        <button id="muteButton" type="button" aria-pressed="false">Mute</button>

        <label>
          <span>Pitch range</span>
          <select id="rangeSelect">
            ${Object.entries(pitchRanges)
              .map(([value, range]) => `<option value="${value}" ${value === "classic" ? "selected" : ""}>${range.label}</option>`)
              .join("")}
          </select>
        </label>

        <label>
          <span>Waveform</span>
          <select id="waveformSelect">
            <option value="sine" selected>Sine</option>
            <option value="triangle">Triangle</option>
            <option value="sawtooth">Sawtooth</option>
            <option value="square">Square</option>
          </select>
        </label>
      </div>

      <div
        class="play-area"
        id="playArea"
        role="application"
        aria-label="Theremin play area. Move the pointer left and right for pitch, bottom to top for volume."
      >
        <div class="axis-label pitch-low">Low</div>
        <div class="axis-label pitch-high">High</div>
        <div class="axis-label volume-low">Quiet</div>
        <div class="axis-label volume-high">Loud</div>
        <div class="grid"></div>
        <div class="marker" id="marker"></div>
      </div>

      <dl class="readouts" aria-label="Current sound values">
        <div>
          <dt>Frequency</dt>
          <dd id="frequencyReadout">110 Hz</dd>
        </div>
        <div>
          <dt>Volume</dt>
          <dd id="volumeReadout">0%</dd>
        </div>
        <div>
          <dt>State</dt>
          <dd id="stateReadout">Inactive</dd>
        </div>
      </dl>
    </section>
  </main>
`;

const startButton = getElement<HTMLButtonElement>("startButton");
const muteButton = getElement<HTMLButtonElement>("muteButton");
const playArea = getElement<HTMLDivElement>("playArea");
const marker = getElement<HTMLDivElement>("marker");
const status = getElement<HTMLDivElement>("status");
const frequencyReadout = getElement<HTMLElement>("frequencyReadout");
const volumeReadout = getElement<HTMLElement>("volumeReadout");
const stateReadout = getElement<HTMLElement>("stateReadout");
const rangeSelect = getElement<HTMLSelectElement>("rangeSelect");
const waveformSelect = getElement<HTMLSelectElement>("waveformSelect");

const audio = new ThereminAudio(getAudioConfig());
let pendingVisualUpdate = false;

startButton.addEventListener("click", () => {
  void startAudio();
});

muteButton.addEventListener("click", () => {
  setMuted(!state.muted);
});

rangeSelect.addEventListener("change", () => {
  const range = pitchRanges[rangeSelect.value] ?? pitchRanges.classic;
  state.minFrequencyHz = range.minFrequencyHz;
  state.maxFrequencyHz = range.maxFrequencyHz;
  state.frequencyHz = mapFrequency(getMarkerXNorm());
  audio.updateConfig(getAudioConfig());
  scheduleVisualUpdate();
});

waveformSelect.addEventListener("change", () => {
  state.waveform = waveformSelect.value as OscillatorType;
  audio.updateConfig(getAudioConfig());
});

playArea.addEventListener("pointerenter", (event) => {
  state.pointerInside = true;
  audio.setPointerInside(true);
  updateFromPointer(event);
});

playArea.addEventListener("pointermove", updateFromPointer);

playArea.addEventListener("pointerleave", () => {
  state.pointerInside = false;
  state.volume = 0;
  audio.setPointerInside(false);
  scheduleVisualUpdate();
});

window.addEventListener("resize", scheduleVisualUpdate);

window.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || isFormControl(event.target)) {
    return;
  }

  event.preventDefault();
  setMuted(!state.muted);
});

scheduleVisualUpdate();

async function startAudio(): Promise<void> {
  try {
    await audio.start();
    state.audioStarted = true;
    startButton.textContent = "Audio Ready";
    status.textContent = "Move inside the play area to make sound. Leave the area to fade out.";
    audio.setMuted(state.muted);
    audio.setPointerInside(state.pointerInside);
    audio.updateSound(state.frequencyHz, state.volume);
    scheduleVisualUpdate();
  } catch {
    status.textContent = "Audio could not start. Click Start Theremin to enable browser audio.";
  }
}

function updateFromPointer(event: PointerEvent): void {
  const rect = playArea.getBoundingClientRect();
  const xNorm = clamp((event.clientX - rect.left) / rect.width, 0, 1);
  const yNorm = clamp(1 - (event.clientY - rect.top) / rect.height, 0, 1);

  state.pointerInside = true;
  state.frequencyHz = mapFrequency(xNorm);
  state.volume = yNorm;

  if (audio.started) {
    audio.updateSound(state.frequencyHz, state.volume);
  }

  marker.style.setProperty("--marker-x", `${xNorm * 100}%`);
  marker.style.setProperty("--marker-y", `${(1 - yNorm) * 100}%`);
  scheduleVisualUpdate();
}

function setMuted(muted: boolean): void {
  state.muted = muted;
  muteButton.textContent = muted ? "Unmute" : "Mute";
  muteButton.setAttribute("aria-pressed", String(muted));
  audio.setMuted(muted);
  scheduleVisualUpdate();
}

function scheduleVisualUpdate(): void {
  if (pendingVisualUpdate) {
    return;
  }

  pendingVisualUpdate = true;
  requestAnimationFrame(() => {
    pendingVisualUpdate = false;
    render();
  });
}

function render(): void {
  const active = state.audioStarted && state.pointerInside && !state.muted;
  const volumePercent = Math.round(state.volume * 100);

  document.body.dataset.audio = state.audioStarted ? "started" : "idle";
  playArea.dataset.active = active ? "true" : "false";
  playArea.dataset.inside = state.pointerInside ? "true" : "false";

  frequencyReadout.textContent = `${Math.round(state.frequencyHz)} Hz`;
  volumeReadout.textContent = `${volumePercent}%`;
  stateReadout.textContent = getStateLabel();
}

function getStateLabel(): string {
  if (!state.audioStarted) {
    return "Inactive";
  }
  if (state.muted) {
    return "Muted";
  }
  if (!state.pointerInside) {
    return "Fading out";
  }
  return "Playing";
}

function getAudioConfig(): ThereminConfig {
  return {
    minFrequencyHz: state.minFrequencyHz,
    maxFrequencyHz: state.maxFrequencyHz,
    waveform: state.waveform
  };
}

function mapFrequency(xNorm: number): number {
  return state.minFrequencyHz * (state.maxFrequencyHz / state.minFrequencyHz) ** xNorm;
}

function getMarkerXNorm(): number {
  const markerX = marker.style.getPropertyValue("--marker-x");
  const parsed = Number.parseFloat(markerX);
  return Number.isFinite(parsed) ? clamp(parsed / 100, 0, 1) : 0;
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element: ${id}`);
  }
  return element as T;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFormControl(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement || target instanceof HTMLButtonElement;
}
