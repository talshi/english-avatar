# Local speech latency check

`fixtures/` contains only short, authored test audio synthesized with Kokoro and one fixed synthetic noise sample. It contains no child recordings. `cases.json` lists the expected in-game decisions for each fixture. These are smoke tests, not an accuracy benchmark for children.

Use the same virtual environment and local Whisper Small English model as the app. Stop the server before timing, and avoid heavy work on the Mac during the run:

```sh
source .venv/bin/activate
python benchmarks/speech_threads.py --threads 4 6 8 --repeat 2
```

Each setting uses the same model and decoder. The command compares the stock 4-thread setting with the requested settings, reports median and 90th-percentile speech recognition times, then flags changed classifications. Timing does not include microphone capture, the browser or playing Pipkin's reply. It never writes a report or sends audio anywhere. [CTranslate2's CPU threading documentation](https://opennmt.net/CTranslate2/parallel.html) explains the thread control.

If one setting is consistently faster without changing decisions on these clips, try it with the actual device and medium-speed replies. For example, to trial six threads without editing any configuration:

```sh
python server.py --stt-threads 6
```

Keep `python server.py` as the comparison. It is 4 threads and now the short encoder window, which is the app's default. Pass `--stt-window full` when you want to compare thread counts on the standard 30 second window instead, and don't change two settings at once. A small speed gain may be noise, and a well-behaved synthetic clip does not verify real speech.

## Encoder window and turn latency

`turn_latency.py` times one turn in the recognizer for every fixture, with the standard window and with the short one, and reports the median saving. `short_window_check.py` runs the same clips through the real judge for their question and reports whether the two windows reach the same decision, so a faster window cannot silently change what the app hears.

```sh
python benchmarks/turn_latency.py --threads 4 --reps 3
python benchmarks/short_window_check.py
```

## Compare model sizes without switching the app

If the [Small English](https://huggingface.co/Systran/faster-whisper-small.en) and [Base English](https://huggingface.co/Systran/faster-whisper-base.en) CTranslate2 models are already downloaded locally, compare both without the microphone:

```sh
python benchmarks/compare_recognizers.py --baseline models/whisper-small.en --candidate models/whisper-base.en
```

For the extra 38-case suite, add `--kokoro-model` and `--kokoro-voices` with paths to your local Kokoro files. This optional suite needs `kokoro-onnx` in the development environment. Use `--speaker af_heart` or `--speaker am_michael` to measure one half at a time. Both models see the same synthetic waves. The script reports canonical decisions and timings only, and exits with code 2 for a regression against the baseline. It never prints a transcript.

**Development result:** Base was faster on Linux x86-64 with the standard full window: 568 ms vs 1,740 ms median inference across eight bundled clips, with 8/8 expected decisions for both on the first pass. In a later pass, Small had two misses on the same fixtures while Base matched all eight, so compare decisions on repeated runs. In a separate 38-case comparison using two synthetic voices, both models gave the same decisions (37/38 expected), at roughly 548 ms for Base vs 1,710 ms for Small. The shared miss was a short “Cat.” The larger comparison was completed in two sequential runs, so use the timing as a rough indication only. Base also missed the reply in a separate synthetic browser capture test. These checks do not establish child or Mac accuracy or a faster end-to-end reply. Small English remains the app default.
