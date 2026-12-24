"""Small, offline-only speech-recognition wrapper shared by lesson and pilot."""
import argparse
import re
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = ROOT / 'models' / 'whisper-small.en'
MODEL_ID = 'Systran/faster-whisper-small.en'


@dataclass(frozen=True)
class SpeechResult:
    text: str
    logprob: float | None
    no_speech: float | None
    ms: int


def load_model(path=DEFAULT_MODEL):
    from faster_whisper import WhisperModel
    if not Path(path).is_dir():
        raise ValueError('Missing Whisper model. Run python speech.py --download first.')
    return WhisperModel(str(path), device='cpu', compute_type='int8', cpu_threads=4, local_files_only=True)


def transcribe(model, audio):
    start = perf_counter()
    segments, _ = model.transcribe(audio, language='en', task='transcribe', beam_size=1, temperature=0.0,
                                   condition_on_previous_text=False, without_timestamps=True)
    segments = list(segments)
    return SpeechResult(' '.join(seg.text.strip() for seg in segments).strip(),
                        round(sum(seg.avg_logprob for seg in segments) / len(segments), 3) if segments else None,
                        round(max(seg.no_speech_prob for seg in segments), 3) if segments else None,
                        round((perf_counter() - start) * 1000))


def phrase_flags(text, expected):
    words = set(re.findall(r"[a-z]+", text.lower()))
    return expected in words, 'please' in words


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--download', action='store_true', required=True, help='One-time adult setup. Downloads only model files.')
    parser.add_argument('--model-dir', type=Path, default=DEFAULT_MODEL)
    args = parser.parse_args()
    from huggingface_hub import snapshot_download
    snapshot_download(MODEL_ID, local_dir=args.model_dir, allow_patterns=['config.json', 'model.bin', 'tokenizer.json', 'vocabulary.*', 'preprocessor_config.json'])
    print(f'Whisper model ready at {args.model_dir}. No internet needed when running the pilot or lesson.')
