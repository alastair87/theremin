# Browser Theremin

A browser-based theremin-style instrument built with Vite, TypeScript, and the Web Audio API. Move the mouse, or wave one hand in front of a local webcam, to control continuous pitch and volume.

## Features

- Real-time oscillator synthesis in the browser.
- Mouse-controlled pitch and volume over a visual play area.
- Webcam hand control using MediaPipe Hand Landmarker.
- Smooth pitch and volume changes to reduce clicks and harsh transitions.
- Start, mute, pitch range, and waveform controls.
- Local audio generation with no external audio files.

## Quick Start

```bash
npm install
npm run dev
```

Open the local Vite URL shown in the terminal, then click `Start Theremin` to enable browser audio.

## How To Play

Mouse mode:

- Select `Mouse` from the input control.
- Move inside the play area.
- Left/right controls pitch.
- Up/down controls volume.
- Leaving the play area fades the volume out.

Camera mode:

- Select `Camera` from the input control.
- Click `Start Camera`.
- Allow webcam access when the browser prompts.
- Raise one hand into view and move your index fingertip.
- Left/right controls pitch.
- Up/down controls volume.
- If no hand is detected, the sound fades out.

Other controls:

- `Mute` silences the output without stopping tracking.
- Space toggles mute when focus is not inside a form control.
- `Pitch range` changes the playable frequency range.
- `Waveform` changes the oscillator shape.

## Development Scripts

```bash
npm run dev
npm run build
npm run preview
npm run sync:mediapipe
```

- `dev`: start the Vite development server.
- `build`: type-check and create a production build.
- `preview`: preview the production build locally.
- `sync:mediapipe`: copy MediaPipe WASM runtime assets from `node_modules` into `public/mediapipe/wasm`.

## Docker

Build a production image:

```bash
docker build -t browser-theremin .
```

Run it locally:

```bash
docker run --rm -p 8080:80 browser-theremin
```

Open `http://localhost:8080`.

The Docker image serves the production Vite build with Nginx. It does not run the Vite development server.

Webcam access works from `localhost` in supported browsers. If the container is served from a non-local host, browsers generally require HTTPS before allowing camera access.

## Webcam And Privacy

Camera access is requested only after clicking `Start Camera`. Video frames stay in the browser and are used locally for hand landmark detection. The app does not record video, upload camera frames, create accounts, or include analytics.

Webcam access works on `localhost` for development. If the app is deployed elsewhere, browsers generally require HTTPS before allowing camera access.

MediaPipe runtime and model assets are vendored under `public/mediapipe` so the app can serve them locally.

## Tech Stack

- Vite
- TypeScript
- Web Audio API
- MediaPipe Tasks Vision

## License

MIT. See [LICENSE.md](LICENSE.md).
