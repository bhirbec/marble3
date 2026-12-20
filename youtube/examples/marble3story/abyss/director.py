"""ABYSS, "The Marble Key": the titles and the sound of a Short whose camera the scene owns.

The shots are in the scene (`scene/src/abyss.ts`), as Marble3 camera moves on a `CameraTimeline`;
`camera()` only says which steps to film and repeats the scene's shot list. Every time is a bar of
the score, read from the scene's `layout()`. The marble's sounds are placed on what Bullet did.
"""

import math
from typing import Any

import numpy as np
from shortkit.cine import Title, scene_camera
from shortkit.frames import FPS
from shortkit.sound import RATE, Stem

SEED = 1460
# Water takes the top off every sound.
LOWPASS_HZ = 6500
FADE_S = 0.5


def camera(log: list[dict[str, Any]], layout: dict[str, Any], cut: str) -> dict[str, Any]:
  cam = scene_camera(layout)
  marks = layout["marks_s"]
  events = {name: round(marks[name], 3) for name in ("release", "wake", "sign", "eyes")}
  cam["events_s"] = {**events, "card": round(layout["seconds"] - FADE_S, 3)}
  return cam


def titles(cam: dict[str, Any], layout: dict[str, Any], cut: str) -> list[Title]:
  seconds = len(cam["scene_frame"]) / FPS
  # The score's licence asks for the credit; a Short's bottom fifth is under the feed's captions.
  credit = "MUSIC  “LONG TIME COMING”  KEVIN MACLEOD  CC BY 4.0"
  small = {"align": "centre", "fill": (232, 234, 244), "shadow": 0.85, "alpha": 1.0}
  return [Title(credit, seconds - 4.5, seconds - 0.3, 0.5, 0.79, 0.0115, tracking=0.1, **small)]


# ---- Sound: restrained design under the score, synthesised and placed on the scene's own moments.


def _env(n: int, attack: float, release: float) -> np.ndarray:
  t = np.arange(n) / RATE
  return np.minimum(1.0, t / max(attack, 1e-4)) * np.exp(-np.maximum(0.0, t - attack) / release)


def _stereo(y: np.ndarray, pan: float = 0.0) -> np.ndarray:
  left, right = math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4)
  return np.stack([y * left, y * right], axis=1).astype(np.float32)


def _lowpass(x: np.ndarray, hz: float) -> np.ndarray:
  k = 1 - math.exp(-2 * math.pi * hz / RATE)
  y = np.empty_like(x)
  acc = 0.0
  for i, v in enumerate(x):
    acc += k * (v - acc)
    y[i] = acc
  return y


def thud(
  seconds: float, freq: float, gain: float, rng: np.random.Generator, pan: float = 0.0
) -> np.ndarray:
  """A soft, low impact: a sine that falls in pitch, with a breath of filtered noise on its front."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  tone_ = np.sin(2 * np.pi * freq * (t + 0.35 * np.exp(-t / 0.05) * 0.05))
  noise = np.convolve(rng.standard_normal(n), np.ones(48) / 48, mode="same") * np.exp(-t / 0.03)
  return _stereo((tone_ * _env(n, 0.004, seconds / 4) + 1.5 * noise) * gain, pan)


def swell(seconds: float, gain: float, rng: np.random.Generator, hz: float = 420.0) -> np.ndarray:
  """Water moving past: low noise that swells to its middle."""
  n = round(seconds * RATE)
  u = np.arange(n) / n
  return _stereo(_lowpass(rng.standard_normal(n), hz) * np.sin(np.pi * u) ** 1.5 * gain * 4)


def tone(
  seconds: float, freq: float, gain: float, attack: float = 0.01, glide: float = 0.0
) -> np.ndarray:
  """A plain synthetic note, optionally gliding up: a light coming on, a machine waking."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  phase = 2 * np.pi * np.cumsum(freq * (1 + glide * t / seconds)) / RATE
  y = np.sin(phase) + 0.3 * np.sin(2 * phase) + 0.15 * np.sin(3.01 * phase)
  return _stereo(y * _env(n, attack, seconds / 3.5) * gain)


def sounds(
  stem: Stem,
  log: list[dict[str, Any]],
  layout: dict[str, Any],
  cam: dict[str, Any],
  rng: np.random.Generator,
) -> None:
  marks = layout["marks_s"]
  at = lambda seconds: round(seconds * FPS)
  stem.put(0, swell(3.6, 0.22, rng), "the submersible comes down")
  stem.put(at(marks["arch"] + 1.2), swell(1.8, 0.2, rng, 600), "through the arch")
  stem.put(at(marks["release"]), tone(0.3, 990, 0.12), "the claw lets go")

  # The marble, from the simulation's own log: where it lands, how fast it rolls, where it seats.
  place = np.array([f["marble"] for f in log])
  speed = np.linalg.norm(np.diff(place, axis=0), axis=1) * FPS
  release = at(marks["release"])
  fall = np.diff(place[:, 1])
  landed = next(k for k in range(release + 3, len(fall)) if fall[k] > fall[k - 1] + 0.002)
  stem.put(landed, thud(0.35, 170, 0.3, rng), "the marble lands on the chute")
  seated = next(k for k in range(landed, len(speed)) if place[k, 2] < -3.3 and speed[k] < 0.25)
  frames = np.arange(landed, seated)
  loud = np.interp(
    np.arange((seated - landed) * RATE // FPS) / RATE * FPS, frames - landed, speed[landed:seated]
  )
  rumble = _lowpass(rng.standard_normal(len(loud)), 260) * loud * 0.55
  stem.put(
    landed, _stereo(rumble.astype(np.float64)), "the marble rolls (its speed in the simulation)"
  )
  stem.put(seated, thud(0.5, 90, 0.45, rng), "the marble seats in the socket")

  stem.put(at(marks["wake"]), thud(1.4, 46, 0.95, rng), "the gate wakes")
  stem.put(at(marks["wake"]), tone(2.6, 98, 0.16, attack=0.4, glide=1.0), "the light runs out")
  # A plate cracking off is a body Bullet was handed: one small knock for every third of them.
  bodies = np.array([f["bodies"] for f in log])
  breaks = np.flatnonzero(np.diff(bodies) > 0)
  for n, frame in enumerate(breaks[1::3]):
    pan = float(rng.uniform(-0.6, 0.6))
    stem.put(
      int(frame) + 1,
      thud(0.22, float(rng.uniform(190, 330)), 0.13, rng, pan),
      f"crust breaks off {n + 1}",
    )
  stem.put(at(marks["sign"]), tone(0.9, 1318.5, 0.07, attack=0.02), "the sign lights")
  stem.put(
    at(marks["sign"] + 0.45), tone(1.1, 1760, 0.06, attack=0.02), "the sign lights, second line"
  )
  stem.put(at(marks["eyes"]), tone(2.2, 61.7, 0.4, attack=0.5, glide=0.5), "the eyes open")
  stem.put(at(marks["eyes"] + 0.9), thud(1.0, 52, 0.55, rng), "the eyes are open")
