# In-Home Workout Coach

A browser-based workout coach that uses the camera and MediaPipe Pose Landmarker to count repetitions locally. The current demo supports squats, jumping jacks, high knees, and push-ups, with timed workout plans and optional Chinese voice prompts.

## What works

- Runs as a Vite web app on desktop or mobile browsers.
- Processes camera frames in the browser; the app does not upload or store video.
- Counts four exercise types with deterministic landmark rules.
- Pauses after prolonged absence; the user must return and click Continue to resume.
- Includes unit tests for repetition counting, plans, session state, and voice pacing.

This is a personal demo, not a medical device or professional fitness assessment. Pose estimates and repetition counts can be wrong. Stop exercising if you feel pain or unwell.

## Quick start

Requirements: Node.js 20+ and pnpm 10+.

```bash
pnpm install
pnpm test
pnpm dev
```

Open the local URL, choose a plan, allow camera access, and start the session. Camera access requires HTTPS except on `localhost`.

## Optional voice assets

Generated speech files are deliberately not committed. The visual demo works without them. By default the app uses subtitles and does not request missing audio files. To generate the bundled Chinese prompts locally:

```bash
python3 -m pip install edge-tts
pnpm tts:edge
VITE_VOICE_ASSETS=true pnpm build
```

The generated MP3 files remain ignored by Git. Review the Edge TTS service and voice terms before redistributing generated audio.

## Privacy

- Camera frames stay in browser memory and are not sent to this repository's server.
- MediaPipe runtime/model files and Google Fonts are fetched from third-party CDNs by default.
- The project includes no analytics, account system, cloud storage, API keys, or prerecorded personal data.
- If you deploy it, add your own privacy notice and consider self-hosting the model, runtime, and fonts.

## Development

```bash
pnpm test
pnpm build
```

Thresholds live in `src/config/thresholds.ts`; workout plans live in `src/config/workoutPlans.ts`; the finite-state repetition logic is in `src/engine/repCounter.ts`.

See [`docs/TECHNICAL_SOLUTION.md`](docs/TECHNICAL_SOLUTION.md) for the implementation overview.

## Known limitations

- One-person, front-camera use is the primary scenario.
- Counting relies on heuristic thresholds, not individualized biomechanics.
- Browser/device support depends on WebGL, camera permissions, and MediaPipe.
- The demo has no accessibility audit or clinical validation.

## License

MIT. See [`LICENSE`](LICENSE). Third-party dependencies retain their own licenses.


## TryAI Lab web preview

Build for the public subpath with `pnpm exec vite build --base /tools/workout/`. The default build omits voice audio; opt in only after generating the files. The hosted preview lives at https://www.tryailab.com/tools/workout/.

## Device acceptance and recording

See [the verified audit and phone recording checklist](docs/ACCEPTANCE-2026-09-16.md). Unit tests and a successful build do not establish camera accuracy or thermal stability. The current default is subtitle mode.
