import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

export type HandControlPoint = {
  active: boolean;
  xNorm: number;
  yNorm: number;
  landmarks: NormalizedLandmark[];
};

type HandTrackingCallbacks = {
  onControlPoint: (point: HandControlPoint) => void;
  onStatus: (message: string) => void;
  onError: (message: string) => void;
};

const MODEL_PATH = "/mediapipe/models/hand_landmarker.task";
const WASM_PATH = "/mediapipe/wasm";
const INDEX_FINGER_TIP = 8;
const LOST_HAND_TIMEOUT_MS = 250;
const POSITION_SMOOTHING = 0.25;

export class HandTrackingController {
  private video: HTMLVideoElement;
  private callbacks: HandTrackingCallbacks;
  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private animationFrameId = 0;
  private lastVideoTime = -1;
  private lastHandTime = 0;
  private smoothedPoint: Pick<HandControlPoint, "xNorm" | "yNorm"> | null = null;
  private running = false;

  constructor(video: HTMLVideoElement, callbacks: HandTrackingCallbacks) {
    this.video = video;
    this.callbacks = callbacks;
  }

  get active(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;
    this.callbacks.onStatus("Loading hand tracking model...");

    try {
      await this.ensureLandmarker();
      this.callbacks.onStatus("Requesting camera access...");

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 960 },
          height: { ideal: 540 }
        },
        audio: false
      });

      this.video.srcObject = this.stream;
      await this.video.play();
      this.callbacks.onStatus("Camera ready. Raise one hand into view.");
      this.detect();
    } catch (error) {
      this.stop();
      this.callbacks.onError(getCameraErrorMessage(error));
    }
  }

  stop(): void {
    this.running = false;

    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = 0;
    }

    for (const track of this.stream?.getTracks() ?? []) {
      track.stop();
    }

    this.stream = null;
    this.video.srcObject = null;
    this.lastVideoTime = -1;
    this.lastHandTime = 0;
    this.smoothedPoint = null;
    this.callbacks.onControlPoint({ active: false, xNorm: 0, yNorm: 0, landmarks: [] });
    this.callbacks.onStatus("Camera stopped.");
  }

  private async ensureLandmarker(): Promise<void> {
    if (this.landmarker) {
      return;
    }

    const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
    this.landmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: MODEL_PATH,
        delegate: "GPU"
      },
      numHands: 1,
      runningMode: "VIDEO"
    });
  }

  private detect = (): void => {
    if (!this.running || !this.landmarker) {
      return;
    }

    if (this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      const landmarks = result.landmarks[0] ?? [];
      const fingertip = landmarks[INDEX_FINGER_TIP];

      if (fingertip) {
        this.lastHandTime = performance.now();
        const smoothed = this.smoothPoint(clamp(fingertip.x, 0, 1), clamp(fingertip.y, 0, 1));
        this.callbacks.onControlPoint({ active: true, xNorm: smoothed.xNorm, yNorm: smoothed.yNorm, landmarks });
        this.callbacks.onStatus("Hand tracking active.");
      } else if (performance.now() - this.lastHandTime > LOST_HAND_TIMEOUT_MS) {
        this.smoothedPoint = null;
        this.callbacks.onControlPoint({ active: false, xNorm: 0, yNorm: 0, landmarks: [] });
        this.callbacks.onStatus("No hand detected.");
      }
    }

    this.animationFrameId = requestAnimationFrame(this.detect);
  };

  private smoothPoint(xNorm: number, yNorm: number): Pick<HandControlPoint, "xNorm" | "yNorm"> {
    if (!this.smoothedPoint) {
      this.smoothedPoint = { xNorm, yNorm };
      return this.smoothedPoint;
    }

    this.smoothedPoint = {
      xNorm: this.smoothedPoint.xNorm + (xNorm - this.smoothedPoint.xNorm) * POSITION_SMOOTHING,
      yNorm: this.smoothedPoint.yNorm + (yNorm - this.smoothedPoint.yNorm) * POSITION_SMOOTHING
    };

    return this.smoothedPoint;
  }
}

function getCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Camera permission was denied. Use mouse mode or allow camera access and try again.";
  }

  if (error instanceof DOMException && error.name === "NotFoundError") {
    return "No webcam was found. Use mouse mode or connect a camera.";
  }

  return "Camera hand tracking could not start.";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
