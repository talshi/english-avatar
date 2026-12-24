# Voice gate first

Run separately with each learner and once as an adult baseline. This checks if the microphone and recognizer hear the target food/drink word, not whether a child understands the scene. Stay nearby and stop if the child gets frustrated. Use the same Mac and mic planned for the lesson. Nothing is uploaded, and there is no voice recording on disk. Set up from a folder that does not sync to iCloud or Drive.

Requires native ARM64 Python 3.11 or 3.12 on Apple Silicon. From Terminal inside the project folder, with internet for the one-time install/model download:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python speech.py --download
```

Disconnect from the internet if you want to prove that the tests still run. Give Terminal microphone permission if macOS prompts.

```sh
python stt_pilot.py --label adult --log adult.csv
python stt_pilot.py --label child-a --log child-a.csv
python stt_pilot.py --label child-b --log child-b.csv
```

The CSVs hold trial codes, match indicators, your independent adult observations, and timings; they omit transcripts by default. They stay in this folder. Omit `--log` to save nothing. Transcripts are shown live in Terminal, whose scrollback may stay visible. Clear the screen and scrollback if needed. Use `--save-transcripts` only if you deliberately want them in the CSV. Filenames must be new for every run. The log-probability and no-speech values are diagnostic model scores, **not percentages or calibrated confidence**. If asked for feedback, share aggregate counts only.

Suggested first-pass gate (a rule of thumb, not a calibrated benchmark): each child hears the prompt and repeats the right item in six positive trials; look for at least five out of six item matches and zero false passes on the two off-target trials. After each recording, note what the child actually said and whether you had to coach. Exclude unsure trials. If a child says the right item but the transcript misses it, log recognition failure. If they confidently ask for a different item and the transcript matches them, log difficulty with the task, not with the recognizer. If scores are low, adjust mic distance or test a stronger local model before adding content. Passing this small test does not prove reliability.
