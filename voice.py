"""Small voice helpers shared by the app and the audio build script.

A pitch shift makes the adult voices sound like small characters. The audio is
resampled to raise the pitch, then stretched back to its original length with an
overlap-add pass, so nothing is sped up and the words stay where they were.
"""
import numpy as np


def pitch_shift(samples: np.ndarray, rate: int, semitones: float) -> tuple[np.ndarray, int]:
    """Return (samples, rate) with the pitch raised by `semitones` and the same length."""
    if not semitones:
        return samples, rate
    factor = 2 ** (semitones / 12)
    raised = _resample(samples, 1 / factor)          # shorter, higher
    stretched = _stretch(raised, factor)             # back to the original length
    return stretched.astype(np.float32), rate


def _resample(samples: np.ndarray, step: float) -> np.ndarray:
    count = int(len(samples) * step)
    if count < 2:
        return samples.copy()
    return np.interp(np.arange(count) * (1 / step), np.arange(len(samples)), samples).astype(np.float32)


def _stretch(samples: np.ndarray, factor: float, frame: int = 1024, hop: int = 256) -> np.ndarray:
    """Overlap-add time stretch: read the input a little faster and cross-fade the frames."""
    target = int(len(samples) * factor)
    out = np.zeros(target + frame, dtype=np.float32)
    window = np.hanning(frame).astype(np.float32)
    read = 0.0
    write = 0
    while write < target:
        start = int(read)
        chunk = samples[start:start + frame]
        if len(chunk) < frame:
            chunk = np.pad(chunk, (0, frame - len(chunk)))
        out[write:write + frame] += chunk * window
        # search a small range for the best continuation, which keeps the phase sane
        if write + frame < target:
            best, best_score = 0, -1.0
            tail = out[write + hop:write + hop + hop]
            for shift in range(-48, 49, 8):
                probe = samples[start + frame + shift:start + frame + shift + hop]
                if len(probe) < hop:
                    continue
                score = float(np.dot(tail, probe))
                if score > best_score:
                    best, best_score = shift, score
            read += hop + best
        else:
            read += hop
        write += hop
    return out[:target]
