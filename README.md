# Pocket Pet Shop

A private, local proof of concept for spoken English: practice “a carrot, please,” then help Pipkin the shopkeeper feed Button and give him water. There are two tasks, no accounts and no child profiling. Allow about 3–5 minutes with an adult for the first run, including repetition and a chance to try the hint. A fast repeat run can finish sooner; there is no countdown except the mic's safety cutoff.

The [curriculum map](curriculum/README.md) connects planned Pre-A1 and A1 scenes to CEFR actions and verified Cambridge word lists. Only the pet shop pilot is built.

## Start with the voice gate

Before deciding whether to build more lessons, follow [PILOT.md](PILOT.md). Use the actual laptop and voices, independently of the game. The pilot reports what Whisper transcribed and compares its item recognition to an adult's observation. Do not use it as a test of pronunciation or language skill.

## Try the scene on the Mac

Use Chrome on the Mac first. From the repository folder, after the one-time setup in [PILOT.md](PILOT.md):

```sh
source .venv/bin/activate
python server.py
```

Open **http://127.0.0.1:8765/**. Chrome permits microphone access on this loopback address. Click Start. The child taps the mic, waits for **Speak now**, speaks, then taps **Done speaking**. The mic stops at that tap, after eight seconds, or if the child leaves the tab. The first use may show a browser permission prompt. If the mic can't be opened, use either picture or check browser and macOS microphone permissions. Stop the server with Control-C.

### The 3D Pipkin (optional, off by default)

The lesson stage is drawn art. Add `?avatar=3d` to the address (for example **http://127.0.0.1:8765/?avatar=3d**) to swap Pipkin for a rigged 3D character while the shop, Button the rabbit and the counter stay drawn. Without that switch nothing 3D loads: the page does not fetch three.js or the model. If the model cannot load, the drawn Pipkin stays on screen.

To check a real device, add `&stats=1` as well (`?avatar=3d&stats=1`). A small line then appears at the bottom of the scene with the median and p95 frame time and the number of frames sampled. Read the median after about fifteen seconds, and say whether the character moves smoothly.

The character is `web/models/pipkin.glb` (about 2.7 MB), built from the Blender script kept outside this repository. three.js and the loader are vendored in `web/vendor/` so the app still makes no external requests. `node tests/avatar3d-stage.cjs` checks that the 3D character lines up with the drawn scene at phone and desktop widths and that the plain page loads nothing 3D.

### Look at the UI without using a microphone

No pip packages, downloads, or mic permission are required for this mode; only Python 3.10+:

```sh
python3 server.py --mock
```

Open the same address. Use the small Mock voice reply menu to test a matched phrase, item-only speech, silence, a different item or a lost voice service. After two misses the game highlights the right picture. Replay English with Hear it; you can also tap the Hebrew lightbulb. The parent summary labels mock runs and contains no voice timings for them.

### Try an installed Ollama model (optional)

The scene works with a canned retry reply even without Ollama. To test the model-backed retry path, run your local Ollama server in its usual way, confirm the exact installed tag, and replace the text in angle brackets. Do not use a cloud tag. Disconnect the Mac from the internet after setup if you want to check offline operation.

```sh
ollama list
python server.py --ollama-model '<exact installed local tag>'
```

The model gets only the lesson item and whether the recognizer heard words, never mic audio or the transcript. It picks one of two already-written friendly retry lines. It cannot invent speech, unlock an item, or change progress. The app uses the stock reply if the model times out, returns anything else, or isn't available. English replies are Kokoro audio rendered in advance so there is no per-turn synthesis delay. Hebrew is a deliberate, prerecorded hint, never an automatic switch in lesson language.

### Other devices are optional, not needed for the first test

An ordinary `http://192.168…` address will not enable the mic. Loopback is the private default. For an optional test on the home LAN, prepare an HTTPS certificate whose IP subject alternative name matches the Mac's private IPv4 address and whose signer the test device already trusts. Keep the private key local. Run only on a private household network you control, not public Wi-Fi, a guest network, or a forwarded port. There is no account system; anyone on a reachable network can load the page while it is on. End the server when you're done. Replace the placeholders below with your own address and paths; open the corresponding `https://` URL and verify the browser shows a trusted connection before allowing the mic.

```sh
python server.py --host '<Mac private IPv4>' --cert '<certificate chain PEM path>' --key '<private key PEM path>'
```

## What to check

- **Instruction:** Do they know when to speak and when to stop without an adult pointing? Count how many spoken turns they start unprompted.
- **Understanding:** Can they ask for the right item, or pick its picture, before any hint? A picture choice after the answer is highlighted is assisted. An inaccurate transcript of a correct utterance is recognition trouble; a faithful transcript of a different item is a learning signal. Note which occurred and replay only the harder task.
- **Timing:** The parent panel estimates the median from the Done tap to the first audible part of the reply. Aim for around 1.5 s typical. For true end-of-utterance to first word, also note whether the child waits before tapping Done; the app does not infer exactly when speech ended. An adult can check a few warm turns with a stopwatch without saving a recording. Report the count and median for normal turns, separating first/cold turns. Keep model-backed retries separate from successful turns when taking notes.
- **Voice:** Check that the English phrases and the two optional Hebrew hints are clear enough on the Mac's speakers, and whether the voice feels warm to the children. The English voice is a pilot choice, not a claim about quality for children.

Typical with the words clearly spoken is the aim, not a verified benchmark. A real Mac mic, children's speech, a real local Ollama model, Safari and a second device on trusted LAN HTTPS all still need validation. The browser used for the prototype checks was Chromium, including a synthetic mic fed to real faster-whisper.

## Privacy and development

The lesson keeps one finished summary in this browser only: match counts, hints, choice paths, and timing estimates. It stores no child name, audio, or transcript; the summary can be cleared from the parent panel. The microphone uses browser capture, not browser speech recognition. Same-origin PCM is processed in memory on the Mac; there are no external requests from the page. The terminal pilot can show transcripts to the adult and only saves them if the adult explicitly opts in. Keep pilot logs in a nonsynced directory. English and Hebrew voice assets contain only authored dialogue, never input recordings.

```sh
python -m unittest discover -s tests -v
```

`tests/browser.cjs` checks the mock scene with Playwright and Chromium. See its header and `TEST_MODE`/`MIC_WAV` variables for synthetic-mic verification. No Node or Playwright is needed to run the POC. `make_audio.py` can regenerate authored clips if the local synthesis packages and model files are available; players don't need them. See [asset credits](credits/README.md).
