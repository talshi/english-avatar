"""Pitch and pace for the two voices.

A small character needs a higher voice, but post-processing audio is what makes a
voice sound robotic. So the pitch comes from resampling (which is exact) and the pace
comes from the voice engine's own speed setting, which is clean. Together they give
a higher voice at the pace we ask for, with no stretching of the audio at all.

    samples, rate = pitch_resample(samples, rate, 3)      # higher, and shorter
    samples, rate = engine(samples, speed=pace / factor)  # the engine slows it back
"""
import numpy as np


def factor_for(semitones: float) -> float:
    """The resampling factor for a pitch change in semitones."""
    return 2 ** (semitones / 12)


def pitch_resample(samples: np.ndarray, rate: int, semitones: float) -> tuple[np.ndarray, int]:
    """Raise the pitch by resampling. The audio gets shorter by the same factor."""
    if not semitones:
        return samples, rate
    factor = factor_for(semitones)
    return _resample(samples, factor).astype(np.float32), rate


def engine_speed(pace: float, semitones: float) -> float:
    """The speed to ask the voice engine for, so that after resampling the pace is `pace`."""
    return pace / factor_for(semitones)


def engine_length_scale(pace: float, semitones: float) -> float:
    """Piper's length scale for the same result: higher is slower."""
    return factor_for(semitones) / pace


def _resample(samples: np.ndarray, factor: float) -> np.ndarray:
    count = int(len(samples) / factor)
    if count < 2:
        return samples.copy()
    return np.interp(np.arange(count) * factor, np.arange(len(samples)), samples)
