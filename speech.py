"""Small, offline-only speech-recognition wrapper shared by lesson and pilot."""
import argparse
import re
from contextvars import ContextVar
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = ROOT / 'models' / 'whisper-small.en'
SHORT_SECONDS = 10
_MAX_TURN_SAMPLES = 8 * 16000
_short_window = ContextVar("short_window", default=False)
MODEL_ID = 'Systran/faster-whisper-small.en'
DEFAULT_THREADS = 4
MAX_THREADS = 24


@dataclass(frozen=True)
class SpeechResult:
    text: str
    logprob: float | None
    no_speech: float | None
    ms: int


def load_model(path=DEFAULT_MODEL, *, cpu_threads=DEFAULT_THREADS):
    from faster_whisper import WhisperModel
    if not Path(path).is_dir():
        raise ValueError('Missing Whisper model. Run python speech.py --download first.')
    class TurnWhisper(WhisperModel):
        def encode(self, features):
            if _short_window.get():
                # Faster-whisper pads every turn to 30 s before encoding. Our turn is bounded
                # to 8 s; keep the whole turn plus at least 2 s of padding, with the same model.
                frames = int(SHORT_SECONDS / self.feature_extractor.time_per_frame)
                features = features[..., :frames].copy(order='C')
            return super().encode(features)

    return TurnWhisper(str(path), device='cpu', compute_type='int8', cpu_threads=cpu_threads, local_files_only=True)


def transcribe(model, audio):
    start = perf_counter()
    segments, _ = model.transcribe(audio, language='en', task='transcribe', beam_size=1, temperature=0.0,
                                   condition_on_previous_text=False, without_timestamps=True)
    segments = list(segments)
    return SpeechResult(' '.join(seg.text.strip() for seg in segments).strip(),
                        round(sum(seg.avg_logprob for seg in segments) / len(segments), 3) if segments else None,
                        round(max(seg.no_speech_prob for seg in segments), 3) if segments else None,
                        round((perf_counter() - start) * 1000))


def transcribe_chat(model, audio, judge, *, fast=True):
    """Return an approved result, elapsed time and route. Never return either transcript."""
    start = perf_counter()
    fell_back = False
    if fast and hasattr(audio, 'ndim') and audio.ndim == 1 and 0 < audio.size <= _MAX_TURN_SAMPLES:
        token = _short_window.set(True)
        try:
            candidate = transcribe(model, audio)
            accepted = judge(candidate, True)
            if accepted is not None:
                return *accepted, round((perf_counter() - start) * 1000), 'short-window'
        except (ValueError, RuntimeError):
            # A backend/build that rejects a shorter encoder input can still use the full path.
            pass
        finally:
            _short_window.reset(token)
        fell_back = True
    outcome, option = judge(transcribe(model, audio), False)
    return outcome, option, round((perf_counter() - start) * 1000), 'full-fallback' if fell_back else 'full-window'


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
