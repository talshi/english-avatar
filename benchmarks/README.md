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

Keep `python server.py` as the comparison. It is still 4 threads and the full encoder window. Don't combine thread tuning with the experimental `--stt-window auto` when comparing. A small speed gain may be noise, and a well-behaved synthetic clip does not verify real speech.
