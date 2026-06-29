import "./styles.css";
import { ThereminAudio, type ThereminConfig } from "./audio";
import { HandTrackingController, type HandControlPoint } from "./handTracking";

type InputMode = "pointer" | "camera";

type ControlPoint = {
  active: boolean;
  xNorm: number;
  yNorm: number;
  source: InputMode;
};

type ThereminState = {
  audioStarted: boolean;
  muted: boolean;
  inputMode: InputMode;
  controlActive: boolean;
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
  inputMode: "pointer",
  controlActive: false,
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
          <p>Click Start, then use the mouse or local webcam to control pitch and volume. Left and right control pitch; up and down control volume.</p>
        </div>
        <div class="status" id="status" aria-live="polite">Click Start Theremin to enable browser audio.</div>
      </div>

      <div class="toolbar" aria-label="Theremin controls">
        <button class="primary" id="startButton" type="button">Start Theremin</button>
        <button id="muteButton" type="button" aria-pressed="false">Mute</button>

        <label>
          <span>Input</span>
          <select id="inputModeSelect">
            <option value="pointer" selected>Mouse</option>
            <option value="camera">Camera</option>
          </select>
        </label>

        <button id="cameraButton" type="button">Start Camera</button>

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

      <div class="performance">
        <div
          class="play-area"
          id="playArea"
          role="application"
          aria-label="Theremin play area. Move the pointer or tracked fingertip left and right for pitch, bottom to top for volume."
        >
          <div class="axis-label pitch-low">Low</div>
          <div class="axis-label pitch-high">High</div>
          <div class="axis-label volume-low">Quiet</div>
          <div class="axis-label volume-high">Loud</div>
          <div class="grid"></div>
          <div class="marker" id="marker"></div>
        </div>

        <aside class="camera-panel" id="cameraPanel" aria-label="Camera hand tracking">
          <div class="camera-preview">
            <video id="cameraVideo" playsinline muted></video>
            <canvas id="cameraOverlay"></canvas>
          </div>
          <p class="camera-status" id="cameraStatus">Camera off.</p>
        </aside>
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
const cameraButton = getElement<HTMLButtonElement>("cameraButton");
const playArea = getElement<HTMLDivElement>("playArea");
const marker = getElement<HTMLDivElement>("marker");
const status = getElement<HTMLDivElement>("status");
const cameraStatus = getElement<HTMLParagraphElement>("cameraStatus");
const cameraVideo = getElement<HTMLVideoElement>("cameraVideo");
const cameraOverlay = getElement<HTMLCanvasElement>("cameraOverlay");
const frequencyReadout = getElement<HTMLElement>("frequencyReadout");
const volumeReadout = getElement<HTMLElement>("volumeReadout");
const stateReadout = getElement<HTMLElement>("stateReadout");
const inputModeSelect = getElement<HTMLSelectElement>("inputModeSelect");
const rangeSelect = getElement<HTMLSelectElement>("rangeSelect");
const waveformSelect = getElement<HTMLSelectElement>("waveformSelect");

const audio = new ThereminAudio(getAudioConfig());
const handTracking = new HandTrackingController(cameraVideo, {
  onControlPoint: updateFromHand,
  onStatus: (message) => {
    cameraStatus.textContent = message;
  },
  onError: (message) => {
    cameraStatus.textContent = message;
  }
});

let pendingVisualUpdate = false;

startButton.addEventListener("click", () => {
  void startAudio();
});

muteButton.addEventListener("click", () => {
  setMuted(!state.muted);
});

cameraButton.addEventListener("click", () => {
  if (handTracking.active) {
    handTracking.stop();
    return;
  }

  void handTracking.start();
});

inputModeSelect.addEventListener("change", () => {
  setInputMode(inputModeSelect.value === "camera" ? "camera" : "pointer");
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
  if (state.inputMode !== "pointer") {
    return;
  }

  updateFromPointer(event);
});

playArea.addEventListener("pointermove", (event) => {
  if (state.inputMode !== "pointer") {
    return;
  }

  updateFromPointer(event);
});

playArea.addEventListener("pointerleave", () => {
  if (state.inputMode !== "pointer") {
    return;
  }

  updateControlPoint({ active: false, xNorm: getMarkerXNorm(), yNorm: 1 - getMarkerYNorm(), source: "pointer" });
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
    status.textContent = state.inputMode === "camera" ? "Start the camera and raise a hand into view." : "Move inside the play area to make sound. Leave the area to fade out.";
    audio.setMuted(state.muted);
    audio.setControlActive(state.controlActive);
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

  updateControlPoint({ active: true, xNorm, yNorm, source: "pointer" });
}

function updateFromHand(point: HandControlPoint): void {
  drawHandOverlay(point);

  if (state.inputMode !== "camera") {
    scheduleVisualUpdate();
    return;
  }

  updateControlPoint({
    active: point.active,
    xNorm: point.active ? point.xNorm : getMarkerXNorm(),
    yNorm: point.active ? 1 - point.yNorm : 1 - getMarkerYNorm(),
    source: "camera"
  });
}

function updateControlPoint(point: ControlPoint): void {
  state.controlActive = point.active;

  if (point.active) {
    state.frequencyHz = mapFrequency(point.xNorm);
    state.volume = point.yNorm;
    marker.style.setProperty("--marker-x", `${point.xNorm * 100}%`);
    marker.style.setProperty("--marker-y", `${(1 - point.yNorm) * 100}%`);
  } else {
    state.volume = 0;
  }

  audio.setControlActive(point.active);

  if (audio.started) {
    audio.updateSound(state.frequencyHz, state.volume);
  }

  scheduleVisualUpdate();
}

function setInputMode(inputMode: InputMode): void {
  state.inputMode = inputMode;
  inputModeSelect.value = inputMode;
  updateControlPoint({ active: false, xNorm: getMarkerXNorm(), yNorm: 1 - getMarkerYNorm(), source: inputMode });
  status.textContent = inputMode === "camera" ? "Start the camera and raise a hand into view." : "Move inside the play area to make sound. Leave the area to fade out.";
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
  const active = state.audioStarted && state.controlActive && !state.muted;
  const volumePercent = Math.round(state.volume * 100);

  document.body.dataset.audio = state.audioStarted ? "started" : "idle";
  playArea.dataset.active = active ? "true" : "false";
  playArea.dataset.inside = state.controlActive ? "true" : "false";
  document.body.dataset.inputMode = state.inputMode;
  cameraButton.textContent = handTracking.active ? "Stop Camera" : "Start Camera";

  frequencyReadout.textContent = `${Math.round(state.frequencyHz)} Hz`;
  volumeReadout.textContent = `${volumePercent}%`;
  stateReadout.textContent = getStateLabel();
}

function drawHandOverlay(point: HandControlPoint): void {
  const context = cameraOverlay.getContext("2d");
  const width = cameraVideo.videoWidth;
  const height = cameraVideo.videoHeight;

  if (!context || width === 0 || height === 0) {
    return;
  }

  if (cameraOverlay.width !== width || cameraOverlay.height !== height) {
    cameraOverlay.width = width;
    cameraOverlay.height = height;
  }

  context.clearRect(0, 0, width, height);

  if (!point.active) {
    return;
  }

  context.fillStyle = "#ffcf56";
  context.strokeStyle = "rgba(255, 255, 255, 0.86)";
  context.lineWidth = 3;

  for (const landmark of point.landmarks) {
    context.beginPath();
    context.arc(landmark.x * width, landmark.y * height, 4, 0, Math.PI * 2);
    context.fill();
  }

  context.beginPath();
  context.arc(point.xNorm * width, point.yNorm * height, 11, 0, Math.PI * 2);
  context.stroke();
}

function getStateLabel(): string {
  if (!state.audioStarted) {
    return "Inactive";
  }
  if (state.muted) {
    return "Muted";
  }
  if (!state.controlActive) {
    return state.inputMode === "camera" ? "Waiting for hand" : "Fading out";
  }
  return state.inputMode === "camera" ? "Hand control" : "Playing";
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

function getMarkerYNorm(): number {
  const markerY = marker.style.getPropertyValue("--marker-y");
  const parsed = Number.parseFloat(markerY);
  return Number.isFinite(parsed) ? clamp(parsed / 100, 0, 1) : 1;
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
