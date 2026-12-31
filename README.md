# Pocket English

A private voice-first English prototype for young beginners. The home screen opens a short conversation with Pipkin, an animated red panda. The child hears an English question, answers out loud, and gets a specific English reply and a related follow-up. Interface controls start in Hebrew, with an English toggle. The original two-task **Pocket Pet Shop** activity is kept at `/shop`; use the navigation link to try it separately.

The optional **Listening game** at `/practice` teaches “jump” and “run”, then asks the child to pick a matching illustration with different animals. **A gift in colour** at `/colors` teaches “red” and “blue” with two balls, then asks for each colour on a kite and on a present, so the colour carries the answer rather than the object. **Pipkin remembers** at `/revisit` brings back water or apple, jumping or running, and red or blue in new scenes without a demonstration. All three listening activities use no microphone and save no results. **Picnic with Pipkin** at `/picnic` is a separate two-turn chat: choose an apple or water and try asking for it. The mic is optional and no picnic report is saved. [The first five oral practices](curriculum/FIRST-SESSIONS.md) show what is playable and what is planned.

The [curriculum map](curriculum/README.md) ties planned Pre-A1 and A1 content to CEFR actions and the Cambridge word lists. The current conversation uses supported Pre-A1 content, with simpler or more demanding Pre-A1 prompts within the same run. No child level is assigned or saved.

## 1. Start with the voice gate

Follow [PILOT.md](PILOT.md) for the one-time install, offline-model download, and voice recognition pilot. It checks the target words against an adult's observation using the actual mic and speakers. It's not a pronunciation or comprehension test. The terminal pilot uses the original pet-shop words. The conversation check in step 3 covers its separate vocabulary.

## 2. Open the conversation on the Mac

In Terminal from the repo folder after the setup above:

```sh
source .venv/bin/activate
python server.py
```

Open **http://127.0.0.1:8765/** in Chrome. This loopback URL allows the browser to ask for microphone permission. Click Start a chat. The child listens to Pipkin, taps the mic, answers, then taps Done speaking. The mic stops at that tap, after fifteen seconds, or if the child leaves the tab. The first use may show a permissions prompt. If the browser cannot open it, tap the hint icon to choose by picture or check macOS and Chrome mic permissions. Stop the server with Control-C.

### The 3D Pipkin (optional, off by default)

The lesson stage is drawn art. Add `?avatar=3d` to the address (for example **http://127.0.0.1:8765/?avatar=3d**) to swap Pipkin for a rigged 3D character while the shop, Button the rabbit and the counter stay drawn. Without that switch nothing 3D loads: the page does not fetch three.js or the model. If the model cannot load, the drawn Pipkin stays on screen.

To check a real device, add `&stats=1` as well (`?avatar=3d&stats=1`). A small line then appears at the bottom of the scene with the median and p95 frame time and the number of frames sampled. Read the median after about fifteen seconds, and say whether the character moves smoothly.

The character is `web/models/pipkin.glb` (about 2.7 MB), built from the Blender script kept outside this repository. three.js and the loader are vendored in `web/vendor/` so the app still makes no external requests. `node tests/avatar3d-stage.cjs` checks that the 3D character lines up with the drawn scene at phone and desktop widths and that the plain page loads nothing 3D.

### Look at the UI without using a microphone
### Microphone mode: tap to talk or hands-free

The default is **Tap to talk**. Before starting a chat, select **Hands-free** to try responding without pressing Done. Start the chat to open the mic; the mode choice alone or reloading the page does not open it. It stays connected only in the active chat. Pipkin waits for roughly three quarters of a second of quiet after a sustained answer, then sends one short turn to the same local recognizer. A long turn is capped at fifteen seconds. An idle mic closes after a minute. Use **Close mic** to pause it, or **Open mic** to resume; ending the chat or leaving the tab closes it. No audio or transcript is stored.

The listening gate is deliberately closed during Pipkin's playback to avoid interpreting the app's own voice as a child's answer. To interrupt a question, tap **My turn to talk**. Voice-over-speaker interruption is not enabled. This first pass uses an adaptive sound-level gate, not a guarantee of separating a child from other nearby voices or loud background noise. If it cuts off long pauses or waits in noisy rooms, use tap to talk. The ordinary local Whisper Small model remains the default. The answer timing from an automatic turn starts at the gate's endpoint, so it excludes the silence the gate waits for.

### Try everything without a microphone

Python 3.10+ is enough for this mode; no model install or download is needed:

```sh
python3 server.py --mock
```

Open the same URL. The development menu lets you simulate a recognized answer, a shorter phrase, a different known answer, silence, or a lost voice service. In the first question the small mock-option menu chooses `cat` or `dog`. The shop has its own demo menu. Nothing is recorded and the summary labels mock runs.

### The animal cafe (A01, local only)

The first A1 scene: a four beat script rather than a question deck. Pipkin welcomes the child to the animal cafe, the child asks for a drink, says whether they want a bottle or a cup, and answers one offer of a sandwich. Pipkin's lines are prerecorded; the local matcher decides what the child meant and either moves to the next beat or asks again. The screen ends with a short summary for the adult: turns heard, whether the request was polite, which drink, which container, the answer to the offer, and how many retries.

Open `/cafe` in voice mode, or the card on the home screen. `--turn-log` prints each scene turn in the terminal, and nothing is written to disk. `python tests/scene_matcher.py` checks the matcher on its own, and `node tests/cafe.cjs` plays the whole scene in mock mode.

### Free conversation with Pipkin (local only)

A bounded free conversation sits next to the lessons. The child talks about their day, Pipkin answers in one short sentence and asks one guiding question. It runs only on your own machine: the local recognizer hears, a local model answers, and the same Kokoro voice speaks. Nothing is uploaded and nothing is saved.

Start it with the local model and the voice:

```sh
source .venv/bin/activate
python server.py --free-model '<exact tag from ollama list>' --kokoro-model models/kokoro.onnx --kokoro-voices models/voices.bin --turn-log
```

Then open `/freechat`, or the card on the home screen. Without `--free-model` Pipkin answers from the authored ladder of eight questions, which is what the tests use. Without the Kokoro paths the reply appears as text but is not spoken. `--turn-log` prints each turn in the terminal: what the child said, which gate fired, the question chosen. It is written to the screen only, never to disk.

With `--turn-log` every turn also prints a timing line, so it is clear where the time goes:

```
[timing] end-of-turn 600ms | stt 1050ms | model first 310ms, full 900ms | tts 1500ms | first audio 2400ms | server total 3200ms
```

`end-of-turn` is how long the page waited after the child stopped talking, `stt` is the recognizer, `model first`/`full` are the local model's first word and whole reply, `tts` is all the speaking, `first audio` is the point the first sound could start, and `server total` is the whole turn on the machine. The reply is spoken sentence by sentence as it arrives, so `first audio` lands after the first sentence instead of after the whole reply.

On an Apple Silicon Mac the recognizer can run on the GPU, which is several times faster than the CPU: `pip install mlx-whisper` once, then add `--stt-mlx`. Without it the server says so and stays on the CPU. The first run downloads the model once.

A child's name is often a word the recognizer has never heard, so give it the name once and it is handed to the recognizer and to the local model:

```
python server.py --free-model '<tag>' --kokoro-model models/kokoro.onnx --kokoro-voices models/voices.bin --stt-mlx --child-name Tal --turn-log
```

The startup line reports which execution providers the voice is really running on (`running on ...`), which is how a GPU backend is confirmed or ruled out.

A Piper voice can be used instead of Kokoro. It is much quicker to speak (about a sixth of the time here) and it is a different voice: install `pip install piper-tts`, download a voice (for example `en_US-amy-medium.onnx` with its `.json` beside it), and pass `--tts-piper-model models/en_US-amy-medium.onnx`. Kokoro stays the default.

How the bounding works: an input gate deflects unkind, scary, adult, personal and out-of-frame turns before any model is called; an output gate rejects a reply that is too long, unkind, or does not end with the approved question; two authored deflection lines name the boundary and hand back a question the child can answer. `python tests/free_gate.py` checks 23 out-of-frame turns, 15 ordinary ones, five bad model replies and a thirty turn run through the ladder. `node tests/freechat.cjs` drives the page in mock mode.

### What is published and what stays local

The tap-a-picture lessons are published as a static site from `docs/` by GitHub Pages: no microphone, no recognizer, no conversation, and nothing is stored. Build it with `python scripts/build_site.py` and check it with `node tests/site.cjs`. The conversation with Pipkin, the recognizer and the voice run only on your own machine; do not publish those, because child audio would have to leave the computer.

### Response timing

Start with the normal command above. Try the same five to ten short replies on two warm runs and note wrong/missed replies as well as the median in the adult panel. That timer ends at the first audible part of Pipkin’s answer. It does not measure the gap before tapping Done.

Most of the wait is the recognizer. A child's turn is capped at 15 seconds, so the server now asks the same local Whisper Small model for a 10 second encoder window first instead of the standard 30 second one. On the synthetic fixtures in `benchmarks/fixtures` this took the decode from about 1.8 s to about 0.35 s median on a two-core Linux machine, with the same decision on all eight clips. When the shorter pass cannot settle a turn - a one-word answer or noise, for example - the server decodes once more with the full window. Measured through the real endpoint on the same machine, a clear answer came back in about 0.36 s and a fallback turn in about 2.0 s, so the fallback adds roughly a third of a second to the standard path rather than doubling the whole wait. Start the server with `--stt-window full` to always use the standard window.

End to end in a browser run with a synthetic microphone and the real recognizer, the panel's median was 0.53 s from the end of the recording to the first sound, and about 0.40 s of that is the recognizer. The rest is the browser fetching and starting the reply clip. A smaller local model (Base English) recognized the same eight fixtures and decoded them in 582 ms against Small English's 1821 ms on the standard window, but these clips are synthesized speech, so try a smaller model with real children through the pilot before changing the default. A Linux synthetic comparison is not a prediction for Apple Silicon or for children, so check the panel's median on your own machine. `python benchmarks/short_window_check.py` re-runs the same-clip comparison without a microphone and `tests/voice_matrix.py` compares canonical answers and warm decode times.

To check whether the same real recognizer runs faster with a different CPU thread count, see the [local benchmark](benchmarks/README.md). It ships with small synthetic fixtures, needs no extra package or recording, and leaves the default unchanged.

### Optional local Ollama selector

Use the exact tag of an installed local model and start your normal local Ollama service. The loop works without Ollama. To compare its bounded selection mode with the default rules:

```sh
ollama list
python server.py --ollama-model '<exact installed local tag>'
```

Pipkin can choose only from the questions allowed by the current topic, in-session support needs, and the lesson's turn history. Speech recognizer output is reduced to a result and, when relevant, a fixed answer label. Ollama receives only a shortlist of authored questions and a generic selection reason, never audio, transcript, or child preferences. It picks a question ID and an authored wording variant; code checks the result against the shortlist. When the child chooses cat versus dog, the follow-up is fixed to that answer. A missing, slow, or invalid model falls back to the approved first choice. No model writes child-facing prose. Kokoro lines are prerecorded locally so playback doesn't wait for synthesis.

### Optional second device on the home LAN

An ordinary `http://192.168…` address will not enable the mic. Loopback is the private default. For a second-device test only, use a certificate whose IP subject alternative name matches the Mac's private IPv4 address, and make sure your test device already trusts the signer. Keep the key private and local. This version has no accounts, so devices on a reachable network can open it while it runs. Do not expose it through a public network or port forwarding.

```sh
python server.py --host '<Mac private IPv4>' --cert '<certificate chain PEM path>' --key '<private key PEM path>'
```

Open the corresponding `https://` address and confirm the connection is trusted before allowing the microphone.

## 3. Does it feel like talking to Pipkin?

Try one adult run answering **cat**, then a fresh run answering **dog**. The acknowledgment must name the intended animal and the next question must ask about that animal, not just move through a predetermined list. Try a silence and an off-topic word too: Pipkin should rephrase or offer pictures, not claim to have understood. Let the game continue after two independent clean answers to see the next question become less supported.

Then try a short uncoached run with each child, post-setup. Don't correct immediately or supply the answers. Keep these notes separately:

| Check | What to mark |
|---|---|
| Did it react to the actual answer? | Correct named acknowledgment and matching follow-up / wrong branch / didn't pick up what the adult heard. Adult can count only clear spoken answers. |
| Felt like a conversation? | Did they answer the related follow-up or say something else to Pipkin of their own accord? Did they laugh, look at, or respond to the character instead of focusing only on the button? Ask after: “What did Pipkin say when you answered?” and “Would you talk to Pipkin again?” Don't tell them which answer you're hoping for. |
| Where was help needed? | Did they find the mic and know when to finish? Try English repetition, an optional UI hint, then picture choices. Record which helped and whether the child's answer was heard correctly. |
| Timing | The parent panel estimates Done tap to first audible sound. Compare a handful of warm turns against the 1.5 s goal and note first/cold turns separately. Also note any gap before the child taps Done; that gap isn't captured by the panel. |

Use the small pilot to decide what to change; two children is not a general usability or accuracy result. If recognition is weak, fix the mic/recognizer before writing more dialogue. If recognition is good and the child still treats it like a quiz, improve timing, illustrations, and follow-ups before adding topics. The Mac microphone, young speakers, real Ollama and LAN HTTPS still need validation.

## Privacy and development

No child accounts, external requests from the page, or transcript/audio persistence in the game. The mic uses browser capture, not browser speech recognition. The same-origin server on the Mac processes short PCM in memory. Latest aggregate summaries and the UI language choice remain in the browser; either activity summary can be cleared. The terminal pilot shows transcripts to the adult and does not save them unless the adult explicitly opts in. Keep any optional logs in a nonsynced folder.

```sh
python -m unittest discover -s tests -v
```

`tests/chat.cjs`, `tests/handsfree.cjs`, `tests/practice.cjs`, `tests/colors.cjs`, `tests/toyshop.cjs`, `tests/putaway.cjs`, `tests/picnic.cjs`, and `tests/browser.cjs` use Playwright and Chromium to validate the conversation in both modes, the three listening lessons, picnic, and pet shop. `node tests/voice-activity.cjs` tests the automatic endpoint separately. See `TEST_MODE` and `MIC_WAV` in the test files for synthetic microphone verification. Neither dependency is needed to play. `make_audio.py` can regenerate prerecorded dialogue from the JSON content files. See [asset credits](credits/README.md).
