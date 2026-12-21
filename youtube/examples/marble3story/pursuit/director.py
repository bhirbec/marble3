"""PURSUIT: the film's shots, the Short cut from them, the titles and the sound.

Every time is a bar of the score (the scene's `layout()` gives the marks in seconds) and every camera
is placed against where the dry run's log says a ship is: behind it, beside it, in its cockpit, or
standing where it is about to pass. `wide` is the film's 16:9 camera, `tall` the Short's 9:16.

The Short is the film's shots at their own speed (never faster: a take at 1.5x films steps 1, 2, 1, 2
apart and judders, measured on #1460's Short), and its music is the film's score at the same moments,
joined at the takes' bar lines (`music_edit_s`), so every hit lands where the film has it.
"""

import math
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from shortkit.cine import Shot, Take, Tempo, Title, ease, solve, when, whole
from shortkit.frames import FPS
from shortkit.sound import RATE, Stem

SEED = 1471
LOWPASS_HZ = 9000
FADE_OUT_S = 3.0
SHORT_FADE_S = 0.9
UP = np.array([0.0, 1.0, 0.0])
Cam = Callable[[float], tuple[np.ndarray, np.ndarray, float, np.ndarray | None]]


def rotate(q: np.ndarray, v: np.ndarray) -> np.ndarray:
  """Vectors `v` (…×3) turned by unit quaternions `q` (…×4, x y z w)."""
  u, w = q[..., :3], q[..., 3:4]
  t = 2 * np.cross(u, v)
  return v + w * t + np.cross(u, t)


class Stage:
  """The ships' paths from the dry run's log, and the places the scene's layout names."""

  def __init__(self, log: list[dict[str, Any]], layout: dict[str, Any]):
    self.layout = layout
    self.tempo = Tempo(**layout["tempo"])
    self.T = layout["marks_s"]
    self.places = layout["places"]
    self.p = {
      "skiff": np.array([f["skiff"] for f in log], float),
      "hunter": np.array([f["hunter"] for f in log], float),
    }
    self.q = {
      "skiff": np.array([f["skiff_q"] for f in log], float),
      "hunter": np.array([f["hunter_q"] for f in log], float),
    }
    self.n = len(log)

  def bar(self, n: float) -> float:
    return self.tempo.bar(n)

  def k(self, t: float) -> int:
    """The log's row for scene time `t`: row k is the scene after k + 1 steps."""
    return min(self.n - 1, max(0, round(t * FPS) - 1))

  def pos(self, ship: str, t: float) -> np.ndarray:
    return self.p[ship][self.k(t)]

  def heading(self, ship: str, t: float, span: float = 0.5) -> np.ndarray:
    """Where the ship is going on the ground plane, averaged over `span` seconds either side."""
    d = self.pos(ship, t + span) - self.pos(ship, t - span)
    d[1] = 0
    n = np.linalg.norm(d)
    return d / n if n > 1e-6 else np.array([1.0, 0.0, 0.0])

  def frame(self, ship: str, t: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Forward, left and up of the ship's travel, level: a frame that does not roll with it."""
    f = self.heading(ship, t)
    return f, np.array([f[2], 0.0, -f[0]]), UP

  def near(self, ship: str, t: float, fwd: float, left: float, up: float) -> np.ndarray:
    """A point `fwd` ahead of, `left` beside and `up` above where the ship is at `t`, in its level frame."""
    f, lf, u = self.frame(ship, t)
    return self.pos(ship, t) + fwd * f + left * lf + up * u

  def smooth(self, ship: str, t: float, sigma: float) -> np.ndarray:
    """The ship's position at `t`, averaged with a Gaussian of `sigma` seconds."""
    k = self.k(t)
    r = max(1, int(3 * sigma * FPS))
    idx = np.clip(np.arange(k - r, k + r + 1), 0, self.n - 1)
    w = np.exp(-0.5 * ((np.arange(-r, r + 1) / FPS) / max(sigma, 1e-3)) ** 2)
    return (self.p[ship][idx] * w[:, None]).sum(0) / w.sum()


# ---- Cameras. Each is a function of scene time giving position, look-at, field of view and up (None: world up).


def chase(
  s: Stage,
  ship: str,
  off: tuple,
  at: tuple = (0, 0, 0),
  fov: float = 50,
  lag: float = 0.12,
  bank: float = 0.0,
) -> Cam:
  """Behind or beside a ship in its level frame (`off` = ahead, left, up), lagging it by `lag` seconds of smoothing.

  `bank` tilts the horizon with the ship's roll, as a fraction of it: an operator leaning into the turn.
  """

  def cam(t: float):
    f, lf, u = s.frame(ship, t)
    base = s.smooth(ship, t, lag) if lag else s.pos(ship, t)
    pos = base + off[0] * f + off[1] * lf + off[2] * u
    look = s.pos(ship, t) + at[0] * f + at[1] * lf + at[2] * u
    up = None
    if bank:
      sup = rotate(s.q[ship][s.k(t)], UP)
      up = (1 - bank) * UP + bank * sup
    return pos, look, fov, up

  return cam


def mount(s: Stage, ship: str, off: tuple, at: tuple, fov: float = 70) -> Cam:
  """Fixed to the ship, rolling with it: a cockpit or a wing camera. `off` and `at` are in its own axes (left, up, nose)."""

  def cam(t: float):
    k = s.k(t)
    q = s.q[ship][k]
    p = s.p[ship][k]
    return (
      p + rotate(q, np.array(off, float)),
      p + rotate(q, np.array(at, float)),
      fov,
      rotate(q, UP),
    )

  return cam


def stand(
  s: Stage,
  where: np.ndarray,
  ship: str,
  fov: float,
  to: np.ndarray | None = None,
  lead: float = 0.0,
  aim: tuple = (0, 0, 0),
) -> Cam:
  """A camera standing at `where` and turning to keep the ship in frame, drifting to `to` over the shot.

  With no `to` it still creeps towards the ship's start, 1.5 m/s: the first pictures after a cut onto a
  still camera and a ship not yet in sight are flattened by the encoder into repeats (QA, #1471's Short).
  """
  span: list[float] = []

  def cam(t: float):
    pos = where
    if span:
      u = min(1.0, max(0.0, (t - span[0]) / (span[1] - span[0])))
      if to is not None:
        pos = where + (to - where) * (0.5 - 0.5 * math.cos(math.pi * u))
      else:
        d = s.pos(ship, span[0]) - where
        pos = where + d / max(np.linalg.norm(d), 1e-6) * 1.5 * (t - span[0])
    look = s.smooth(ship, t + lead, 0.06) + np.array(aim, float)
    return pos, look, fov, None

  cam.span = span  # type: ignore[attr-defined]
  return cam


# The ringed giant's direction (scene/src/world/sky.ts, PLANET): the ending looks at it.
PLANET = np.array([0.86, 0.33, -0.3]) / np.linalg.norm([0.86, 0.33, -0.3])


def toward_planet(
  s: Stage,
  t0: float,
  t1: float,
  r: tuple,
  a: tuple,
  h: tuple,
  fov: float,
  glide: bool = False,
  lead: float = 45,
) -> Cam:
  """Round the skiff and back from it while it climbs, looking past it at the planet: radius `r`,
  angle `a` (radians off straight behind) and height `h` each eased from first to second over the shot.

  The camera looks `lead` metres past the skiff towards the planet. `glide` starts the move already under way: eased from rest, the film's first pictures of a high sky
  were too alike for QA (repeats at 170.08 s)."""
  ahead = PLANET * np.array([1, 0, 1])
  ahead /= np.linalg.norm(ahead)
  side = np.array([ahead[2], 0, -ahead[0]])

  def cam(t: float):
    u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
    u = ease(u) if glide else 0.5 - 0.5 * math.cos(math.pi * u)
    rr, aa, hh = (x[0] + (x[1] - x[0]) * u for x in (r, a, h))
    base = s.smooth("skiff", t, 0.3)
    pos = base + rr * (-math.cos(aa) * ahead + math.sin(aa) * side) + hh * UP
    return pos, base + lead * PLANET, fov, None

  return cam


def watching(s: Stage, back: float, up: float, fov: float) -> Cam:
  """Behind the hunter on its line to the skiff, `back` metres and `up` above: it in the foreground, the skiff beyond."""

  def cam(t: float):
    h, k = s.smooth("hunter", t, 0.3), s.smooth("skiff", t, 0.1)
    away = (h - k) / max(np.linalg.norm(h - k), 1e-6)
    return h + back * away + up * UP, h + 0.3 * (k - h), fov, None

  return cam


def gantry(s: Stage, back: float = 100, fov: float = 72) -> Cam:
  """The canyon's mouth from `back` metres, high over its line, creeping in at 3 m/s: the gantry is
  72 m wide, so a tall frame holds it whole only from a hundred metres."""
  sign = np.array(s.places["sign"]["at"], float) * np.array([1, 0, 1])
  along = np.array(s.places["sign"]["heading"], float)
  t0 = s.bar(31.25)

  def cam(t: float):
    return (
      sign - (back - 3 * (t - t0)) * along + np.array([0, 24.0, 0]),
      sign + np.array([0, 11.0, 0]),
      fov,
      None,
    )

  return cam


@dataclass
class Rig(Shot):
  """A shot whose camera is a function of scene time rather than of the shot's progress."""

  cam_wide: Cam | None = None
  cam_tall: Cam | None = None
  look: dict[str, Any] = field(default_factory=dict)

  def at(self, t: float, frame: str) -> tuple[np.ndarray, np.ndarray, float, dict[str, Any]]:
    cam = self.cam_tall if frame == "tall" and self.cam_tall else self.cam_wide
    assert cam is not None
    span = getattr(cam, "span", None)
    if span is not None and not span:
      span.extend([self.start, self.end])
    pos, look, fov, up = cam(t)
    up = UP if up is None else up / np.linalg.norm(up)
    aux = {**self.look, "up": [round(float(v), 5) for v in up]}
    return pos, look, fov, aux


def _none(u: float):
  raise AssertionError("a Rig's route is its camera")


OPEN = {"bloom": 0.42, "exposure": 1.0, "shadow": 70.0}
WIDE = {**OPEN, "shadow": 160.0}
CANYON = {**OPEN, "exposure": 1.05, "shadow": 80.0}
CAVE = {**OPEN, "exposure": 1.55, "bloom": 0.55, "shadow": 40.0}


class Reel:
  def __init__(self, s: Stage):
    self.s, self.shots = s, []

  def add(
    self,
    name: str,
    b0: float,
    b1: float,
    wide: Cam,
    tall: Cam | None = None,
    look: dict | None = None,
  ) -> None:
    t0 = 0.0 if b0 == 0 else self.s.bar(b0)
    self.shots.append(
      Rig(name, t0, self.s.bar(b1), _none, None, cam_wide=wide, cam_tall=tall, look=look or OPEN)
    )


def desert(r: Reel) -> None:
  """The dunes, the hunter, the ambush and the dive."""
  s, bar, P = r.s, r.s.bar, r.s.places
  hd = lambda key: np.array(P[key]["heading"], float)
  # The dune sea, and something small and fast crossing it.
  # Behind and above the skiff, looking where it goes: the dunes, the haze and the rings over them.
  r.add(
    "vista",
    0,
    3,
    chase(s, "skiff", (-30, 5, 22), (50, -4, 14), 46, lag=0.6),
    chase(s, "skiff", (-24, 4, 18), (50, -4, 20), 66, lag=0.6),
    WIDE,
  )
  skim = s.near("skiff", bar(4.4), 0, -7, 1.4)
  r.add(
    "skim", 3, 5.5, stand(s, skim, "skiff", 44, lead=0.15), stand(s, skim, "skiff", 62, lead=0.15)
  )
  r.add(
    "low",
    5.5,
    8,
    chase(s, "skiff", (-8.5, 1.8, 1.6), (6, 0, 0.6), 46, bank=0.2),
    chase(s, "skiff", (-7.0, 1.0, 1.8), (6, 0, 0.5), 62, bank=0.2),
  )
  # The name on the flank, whole and held for five seconds.
  r.add(
    "marking",
    8,
    11,
    chase(s, "skiff", (-0.1, 5.2, 0.7), (-0.25, 0, 0.0), 34, lag=0.05),
    chase(s, "skiff", (-0.1, 4.6, 0.7), (-0.25, 0, 0.0), 40, lag=0.05),
  )
  r.add(
    "front",
    11,
    13,
    chase(s, "skiff", (11, -1.5, 0.9), (0, 0, 0.6), 42, lag=0.3),
    chase(s, "skiff", (10, -1.0, 0.9), (0, 0, 0.8), 60, lag=0.3),
  )
  r.add(
    "planet",
    13,
    16,
    chase(s, "skiff", (-30, 4, 2.5), (60, -8, 26), 40, lag=0.5),
    chase(s, "skiff", (-24, 3, 2.5), (60, -8, 34), 60, lag=0.5),
    WIDE,
  )

  # The build: a shadow, then what casts it.
  r.add(
    "shadow",
    16,
    18,
    chase(s, "skiff", (-8, 5, 24), (12, -2, 0), 56, lag=0.25),
    chase(s, "skiff", (-6, 4, 20), (12, -2, 0), 70, lag=0.25),
    {**OPEN, "shadow": 220.0},
  )
  r.add(
    "reveal",
    18,
    20,
    chase(s, "skiff", (6.5, 1.6, 0.4), (-40, 0, 14), 44, lag=0.08),
    chase(s, "skiff", (6.0, 1.2, 0.6), (-40, 0, 16), 64, lag=0.08),
    {**OPEN, "shadow": 120.0},
  )
  r.add(
    "scale",
    20,
    22,
    chase(s, "skiff", (26, -42, 4), (-34, 0, 9), 46, lag=0.3),
    chase(s, "skiff", (22, -30, 4), (-34, 0, 11), 66, lag=0.3),
    WIDE,
  )
  r.add(
    "guns",
    22,
    23.75,
    chase(s, "hunter", (30, -10, -3), (16, 0, 0), 40, lag=0.2),
    chase(s, "skiff", (6, -1.5, 0.6), (-30, 0, 9), 66, lag=0.15),
    {**OPEN, "shadow": 120.0},
  )
  r.add(
    "hush",
    23.75,
    24,
    chase(s, "skiff", (3.2, 0.6, 0.7), (0, 0, 0.1), 40, lag=0.05),
    chase(s, "skiff", (3.0, 0.4, 0.8), (0, 0, 0.2), 60, lag=0.05),
  )

  # The ambush, on the drop.
  r.add(
    "ambush",
    24,
    26,
    chase(s, "skiff", (-22, 6, 9), (10, 0, 0), 52, lag=0.3, bank=0.1),
    chase(s, "skiff", (-16, 3, 8), (8, 0, 0), 68, lag=0.3, bank=0.1),
    {**OPEN, "shadow": 120.0},
  )
  r.add(
    "jink",
    26,
    28,
    chase(s, "skiff", (1, -9, 1.2), (2, 0, 0.3), 44, lag=0.2, bank=0.15),
    chase(s, "skiff", (1, -7, 1.0), (2, 0, 0.3), 64, lag=0.2, bank=0.15),
  )
  r.add(
    "gunner",
    28,
    29.5,
    chase(s, "hunter", (-26, 7, 14), (80, 0, -14), 50, lag=0.1),
    chase(s, "hunter", (-22, 5, 12), (80, 0, -14), 66, lag=0.1),
  )
  rim = np.array(P["canyon"]["at"]) - 20 * hd("canyon") + np.array([0, 40.0, 0])
  r.add(
    "rim",
    29.5,
    31.25,
    stand(s, rim + np.array([0, 3.0, 0]), "skiff", 50, lead=0.1),
    stand(s, rim + np.array([0, 3.0, 0]), "skiff", 66, lead=0.1),
  )
  # High behind the skiff as it drops into the canyon: the gantry comes over the top of the frame.
  r.add(
    "dive",
    31.25,
    33,
    gantry(s, 85, 50),
    gantry(s),
    CANYON,
  )


def canyon(r: Reel) -> None:
  """The canyon, the slot, the window, the rockfall, the loop and the cave."""
  s, bar, P = r.s, r.s.bar, r.s.places
  hd = lambda key: np.array(P[key]["heading"], float)
  cockpit = lambda fov=74: mount(s, "skiff", (0, 0.4, 0.62), (0, 0.18, 24), fov)
  cockpit_t = lambda fov=88: mount(s, "skiff", (0, 0.42, 0.55), (0, 0.12, 24), fov)
  r.add("cockpit", 33, 35, cockpit(), cockpit_t(), CANYON)
  r.add(
    "walls",
    35,
    36,
    chase(s, "skiff", (-6.5, 1.2, 1.4), (6, 0, 0), 56, lag=0.08, bank=0.3),
    chase(s, "skiff", (-5.5, 0.8, 1.6), (6, 0, 0), 72, lag=0.08, bank=0.3),
    CANYON,
  )
  slot = np.array(P["slot"]["at"]) + 26 * np.array(P["slot"]["heading"]) + np.array([0, 6.5, 0])
  r.add("slot", 36, 37, stand(s, slot, "skiff", 52), stand(s, slot, "skiff", 70), CANYON)
  r.add("slot-cockpit", 37, 39, cockpit(), cockpit_t(), CANYON)
  hole = np.array(P["window"]["hole"], float)
  win = (
    hole
    + 16 * hd("window")
    + np.array([0, 1.0, 0])
    + 3 * np.array([hd("window")[2], 0, -hd("window")[0]])
  )
  r.add("window", 39, 40.75, stand(s, win, "skiff", 54), stand(s, win, "skiff", 70), CANYON)
  r.add(
    "behind",
    40.75,
    42.5,
    chase(s, "skiff", (-9, 0.5, 2.6), (12, 0, 4), 60, lag=0.15, bank=0.25),
    chase(s, "skiff", (-7, 0.5, 2.2), (10, 0, 4), 74, lag=0.15, bank=0.25),
    CANYON,
  )
  fall = s.near("skiff", bar(44.4), 30, 4, 1.5)
  r.add(
    "rockfall",
    42.5,
    45,
    stand(s, fall, "skiff", 60, aim=(0, 6, 0)),
    stand(s, fall, "skiff", 74, aim=(0, 8, 0)),
    CANYON,
  )
  r.add("cockpit-2", 45, 47.25, cockpit(), cockpit_t(), CANYON)
  r.add("loop-cockpit", 47.25, 48.25, cockpit(80), cockpit_t(92), CANYON)
  side = (
    np.array(P["loop"]["at"])
    + 18 * hd("loop")
    + 8 * np.array([hd("loop")[2], 0, -hd("loop")[0]])
    + np.array([0, 3.0, 0])
  )
  r.add(
    "loop",
    48.25,
    50,
    stand(s, side, "skiff", 58, aim=(0, 2, 0)),
    stand(s, side, "skiff", 76, aim=(0, 2, 0)),
    CANYON,
  )
  r.add(
    "overhead",
    50,
    52,
    chase(s, "skiff", (8, 3, -0.6), (-10, 0, 20), 64, lag=0.1),
    chase(s, "skiff", (7, 2, -0.5), (-10, 0, 22), 78, lag=0.1),
    CANYON,
  )
  r.add("cockpit-3", 52, 54, cockpit(), cockpit_t(), CANYON)
  r.add(
    "mouth",
    54,
    56,
    chase(s, "skiff", (-13, 0, 6), (14, 0, -1), 54, lag=0.3),
    chase(s, "skiff", (-11, 0, 5), (14, 0, -1), 70, lag=0.3),
    CANYON,
  )

  # The cave, on the breakdown.
  r.add(
    "cave",
    56,
    58.5,
    chase(s, "skiff", (-6, 0.4, 1.3), (8, 0, 0), 58, lag=0.1),
    chase(s, "skiff", (-5, 0.3, 1.2), (8, 0, 0), 74, lag=0.1),
    CAVE,
  )
  r.add("cave-cockpit", 58.5, 61, cockpit(), cockpit_t(), CAVE)
  r.add(
    "cave-side",
    61,
    63.25,
    chase(s, "skiff", (-4.5, 1.2, 2.0), (6, 0, 0.2), 52, lag=0.08),
    chase(s, "skiff", (-4.0, 1.0, 1.8), (6, 0, 0.3), 70, lag=0.08),
    CAVE,
  )
  r.add("light", 63.25, 64, cockpit(), cockpit_t(), CAVE)


def drive(r: Reel) -> None:
  """Out of the cave, the bridge, and away."""
  s, bar, P = r.s, r.s.bar, r.s.places
  hd = lambda key: np.array(P[key]["heading"], float)
  cockpit = lambda fov=74: mount(s, "skiff", (0, 0.4, 0.62), (0, 0.18, 24), fov)
  cockpit_t = lambda fov=88: mount(s, "skiff", (0, 0.42, 0.55), (0, 0.12, 24), fov)
  # Out, and the second drop.
  light = np.array(P["light"]["at"]) + 30 * hd("light") + np.array([0, 9.0, 0])
  r.add("burst", 64, 66, stand(s, light, "skiff", 58), stand(s, light, "skiff", 74), CANYON)
  r.add(
    "returns",
    66,
    68,
    chase(s, "hunter", (-30, 14, 16), (60, 0, -30), 56, lag=0.25),
    chase(s, "hunter", (-24, 10, 12), (60, 0, -30), 72, lag=0.25),
    CANYON,
  )
  r.add("cockpit-4", 68, 70, cockpit(), cockpit_t(), CANYON)
  r.add(
    "chase",
    70,
    71.75,
    chase(s, "skiff", (-8, 0.6, 1.8), (10, 0, 2), 56, lag=0.1, bank=0.25),
    chase(s, "skiff", (-6.5, 0.5, 1.6), (10, 0, 2.5), 72, lag=0.1, bank=0.25),
    CANYON,
  )
  nd = np.array(P["needle"]["at"]) + 24 * hd("needle") + np.array([0, 3.0, 0])
  r.add(
    "needle",
    71.75,
    72.6,
    stand(s, nd, "skiff", 62, aim=(0, 1, 0)),
    stand(s, nd, "skiff", 78, aim=(0, 1, 0)),
    CANYON,
  )
  bridge = np.array(P["needle"]["bridge"], float)
  beyond = np.array(P["needle"]["at"]) + 42 * hd("needle") + np.array([0, 13.0, 0])
  r.add(
    "collapse",
    72.6,
    75,
    stand(s, beyond, "skiff", 50, to=beyond + 8 * hd("needle"), aim=(0, 0, 0)),
    stand(s, beyond, "skiff", 72, aim=(0, 0, 0)),
    {**CANYON, "shadow": 110.0},
  )
  # Backing away from the falling bridge at 3 m/s, held on it rather than on the skiff.
  r.shots[-1].cam_wide = lambda t, b=beyond, br=bridge: (
    b + 3 * hd("needle") * (t - bar(72.6)),
    br + np.array([0, -6.0, 0]) - 18 * hd("needle"),
    50.0,
    None,
  )
  r.shots[-1].cam_tall = lambda t, b=beyond, br=bridge: (
    b + 3 * hd("needle") * (t - bar(72.6)),
    br + np.array([0, -8.0, 0]) - 18 * hd("needle"),
    74.0,
    None,
  )
  r.add(
    "out",
    75,
    77,
    chase(s, "skiff", (-10, 2.5, 2.2), (14, 0, 1), 54, lag=0.2, bank=0.2),
    chase(s, "skiff", (-8, 2, 2), (14, 0, 1.5), 70, lag=0.2, bank=0.2),
  )
  r.add(
    "lost",
    77,
    80,
    chase(s, "hunter", (-60, -40, 40), (0, 0, 0), 50, lag=0.4),
    chase(s, "hunter", (-50, -30, 30), (0, 0, 0), 70, lag=0.4),
    WIDE,
  )

  # The escape, on the last drive.
  r.add(
    "boost",
    80,
    82,
    chase(s, "skiff", (-7, 1.4, 1.2), (8, 0, 1.5), 54, lag=0.18, bank=0.35),
    chase(s, "skiff", (-9, 0.8, 1.6), (8, 0, 1.5), 66, lag=0.18, bank=0.35),
  )
  r.add(
    "climb",
    82,
    86,
    chase(s, "skiff", (3, -15, -2), (-1, 0, 1), 48, lag=0.4, bank=0.2),
    chase(s, "skiff", (5, -20, -3), (4, 0, 3), 64, lag=0.4),
    WIDE,
  )
  r.add(
    "behind-it",
    86,
    90,
    watching(s, 70, 8, 56),
    chase(s, "hunter", (-40, 10, 12), (200, 0, 70), 66, lag=0.4),
    WIDE,
  )
  r.add(
    "away",
    90,
    97,
    toward_planet(s, bar(90), bar(97), (14, 36), (0.7, -0.7), (-2, -7), 46, glide=True, lead=18),
    toward_planet(s, bar(94.5), bar(97), (13, 19), (0.25, -0.25), (-2, -3), 64),
    WIDE,
  )


def shots(s: Stage) -> list[Rig]:
  r = Reel(s)
  for part in (desert, canyon, drive):
    part(r)
  return r.shots


def short_cut(s: Stage) -> list[Take]:
  """The Short: nine stretches of the film at its own speed, ambush first; about 40 s."""
  bar = s.bar
  spans = [
    ("guns", 22.5, 23.75),
    ("hush", 23.75, 24),
    ("ambush", 24, 25.5),
    ("rim", 31, 31.25),
    ("dive", 31.25, 32.5),
    ("cockpit", 33, 33.5),
    ("window", 39.5, 40.75),
    ("behind", 40.75, 41),
    ("loop-cockpit", 47.25, 48.25),
    ("loop", 48.25, 49),
    ("mouth", 54.5, 56),
    ("cave", 56, 56.5),
    ("cave-side", 62.75, 63.25),
    ("light", 63.25, 64),
    ("burst", 64, 65.25),
    ("needle", 71.75, 72.6),
    ("collapse", 72.6, 74.5),
    ("boost", 80, 82),
    ("away", 94.5, 97),
  ]
  return [Take(name, bar(a), bar(b)) for name, a, b in spans]


def music_edit(cut: list[Take]) -> list[list[float]]:
  """The score under a cut: the film's music at each take's moments, contiguous takes merged."""
  out: list[list[float]] = []
  for take in cut:
    if out and abs(out[-1][1] - take.start) < 1e-6:
      out[-1][1] = take.end
    else:
      out.append([take.start, take.end])
  return [[round(a, 4), round(b, 4)] for a, b in out]


def camera(log: list[dict[str, Any]], layout: dict[str, Any], cut: str) -> dict[str, Any]:
  s = Stage(log, layout)
  film = shots(s)
  if cut == "film":
    takes = whole(film)
    cam = solve(film, takes, "wide", (0.0, FADE_OUT_S))
  else:
    takes = short_cut(s)
    cam = solve(film, takes, "tall", (0.0, SHORT_FADE_S))
  seconds = len(cam["pos"]) / FPS
  events = {
    name: round(t, 3)
    for name in ("ambush", "dive", "window", "loop", "cave", "burst", "collapse", "boost")
    if (t := when(cam, s.T[name])) is not None
  }
  cam["events_s"] = {
    **events,
    "card": round(seconds - (FADE_OUT_S if cut == "film" else SHORT_FADE_S), 3),
  }
  cam["music_edit_s"] = music_edit(takes)
  cam["music_start_s"] = cam["music_edit_s"][0][0]
  return cam


MUSIC = "MUSIC  “FURIOUS FREAK”  KEVIN MACLEOD (INCOMPETECH.COM)  CC BY 4.0"


def titles(cam: dict[str, Any], layout: dict[str, Any], cut: str) -> list[Title]:
  seconds = len(cam["pos"]) / FPS
  small = {"fill": (236, 236, 244), "shadow": 0.85, "alpha": 1.0}
  if cut == "film":
    return [
      Title("KESSARA", 1.2, 7.0, 0.06, 0.80, 0.042, tracking=0.6, shadow=0.75, alpha=1.0),
      Title(
        "THE DUNE SEA  ·  UNDER THE RINGS", 1.9, 7.0, 0.0615, 0.884, 0.0175, tracking=0.32, **small
      ),
      Title(MUSIC, seconds - 9.5, seconds - 1.2, 0.0605, 0.91, 0.0195, tracking=0.1, **small),
    ]
  # A Short's top and bottom fifths are under the feed's own buttons: the credit sits inside them,
  # on two lines large enough to read on a phone.
  lines = ("MUSIC  “FURIOUS FREAK”  KEVIN MACLEOD", "INCOMPETECH.COM  ·  CC BY 4.0")
  return [
    Title(
      line, seconds - 4.6, seconds - 0.2, 0.5, y, 0.0165, align="centre", tracking=0.06, **small
    )
    for line, y in zip(lines, (0.745, 0.772), strict=True)
  ]


# ---- Sound: designed under the score, synthesised and placed on the scene's own moments.


def _stereo(y: np.ndarray, pan: float | np.ndarray = 0.0) -> np.ndarray:
  return np.stack(
    [y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], axis=1
  ).astype(np.float32)


def _band(noise: np.ndarray, lo: float, hi: float) -> np.ndarray:
  spec = np.fft.rfft(noise)
  f = np.fft.rfftfreq(len(noise), 1 / RATE)
  spec[(f < lo) | (f > hi)] = 0
  return np.fft.irfft(spec, len(noise))


def boom(seconds: float, freq: float, gain: float, rng: np.random.Generator) -> np.ndarray:
  """An impact: a falling sub tone under a burst of low noise."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  tone = np.sin(2 * np.pi * freq * t * (1 + 0.8 * np.exp(-t / 0.06)))
  noise = _band(rng.standard_normal(n), 40, 1800) * np.exp(-t / (seconds / 5))
  env = np.minimum(1.0, t / 0.003) * np.exp(-t / (seconds / 3.5))
  y = (tone * env + 2.2 * noise / (np.abs(noise).max() + 1e-9)) * gain
  return _stereo(y)


def zap(seconds: float, gain: float, pan: float = 0.0) -> np.ndarray:
  """A bolt leaving its gun: a bright tone diving in pitch."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  f = 900 * np.exp(-t / (seconds / 2.2)) + 140
  ph = 2 * np.pi * np.cumsum(f) / RATE
  y = (
    (np.sin(ph) + 0.35 * np.sign(np.sin(ph * 0.5)))
    * np.exp(-t / (seconds / 3))
    * np.minimum(1, t / 0.002)
  )
  return _stereo(y * gain, pan)


def whoosh(
  seconds: float,
  gain: float,
  rng: np.random.Generator,
  pan: tuple[float, float] = (0.0, 0.0),
  bright: float = 1.0,
) -> np.ndarray:
  """Air torn by something fast: band noise swelling to its middle and panning across."""
  n = round(seconds * RATE)
  u = np.arange(n) / max(1, n - 1)
  y = _band(rng.standard_normal(n), 120, 900 + 2600 * bright)
  y = y / (np.abs(y).max() + 1e-9) * np.sin(np.pi * u) ** 1.6
  return _stereo(y * gain, pan[0] + (pan[1] - pan[0]) * u)


def hum(seconds: float, freq: float, gain: float, attack: float, release: float) -> np.ndarray:
  """A held engine note with a little beating: the hunter's drone, the cave's air."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  y = (
    np.sin(2 * np.pi * freq * t)
    + 0.5 * np.sin(2 * np.pi * freq * 1.503 * t)
    + 0.25 * np.sin(2 * np.pi * freq * 2.01 * t)
  )
  env = np.minimum(1, t / attack) * np.minimum(1, (seconds - t) / release)
  return _stereo(y * env * gain)


def rumble(seconds: float, gain: float, rng: np.random.Generator) -> np.ndarray:
  """Rock giving way: low noise that swells, holds and dies."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  y = _band(rng.standard_normal(n), 25, 380)
  y = y / (np.abs(y).max() + 1e-9) * np.minimum(1, t / 0.15) * np.exp(-t / (seconds / 2.5))
  return _stereo(y * gain)


def sounds(
  stem: Stem,
  log: list[dict[str, Any]],
  layout: dict[str, Any],
  cam: dict[str, Any],
  rng: np.random.Generator,
) -> None:
  """Each sound where the cut shows its moment, and left out where the cut skips it."""
  s = Stage(log, layout)
  T, bar = s.T, s.bar
  steps = np.array(cam["scene_frame"])

  def hit(scene_s: float, clip: np.ndarray, name: str) -> None:
    t = when(cam, scene_s)
    if t is not None:
      stem.put(round(t * FPS), clip, name)

  def bed(scene_s: float, seconds: float, make, name: str) -> None:
    """A lasting sound, cut to the stretch of it the cut shows."""
    t = when(cam, scene_s)
    if t is None:
      return
    end = int(np.searchsorted(steps, round((scene_s + seconds) * FPS))) / FPS
    if end - t > 0.1:
      stem.put(round(t * FPS), make(end - t), name)

  # Fly-bys: the skiff past a standing camera.
  for name, at, pan in (
    ("skim", bar(4.4), (-0.8, 0.8)),
    ("rim", bar(31.1), (0.6, -0.6)),
    ("slot", bar(36.45), (-0.5, 0.5)),
    ("window", bar(40.05), (0.5, -0.5)),
    ("burst", bar(64.4), (-0.6, 0.6)),
    ("needle", bar(72.05), (0.4, -0.4)),
  ):
    hit(at - 0.45, whoosh(1.1, 0.5, rng, pan, 1.6), f"fly-by {name}")
  # The hunter: a drone that arrives with its shadow.
  bed(
    T["shadow"], T["ambush"] - T["shadow"], lambda sec: hum(sec, 46, 0.22, 1.5, 0.3), "hunter drone"
  )
  bed(
    T["charge"],
    T["hush"] - T["charge"],
    lambda sec: hum(sec, 92, 0.12, sec * 0.9, 0.05),
    "guns charging",
  )
  for shot in layout["shots"]:
    hit(shot["fire"], zap(0.32, 0.16), "bolt")
    big = 1.0 if shot["kind"] in ("sand", "arch") else 0.7
    hit(
      shot["hit"],
      boom(1.1 if shot["kind"] != "arch" else 2.0, 52, 0.55 * big, rng),
      f"impact {shot['kind']}",
    )
  hit(T["collapse"] + 0.1, rumble(5.5, 0.9, rng), "the bridge falls")
  hit(T["collapse"] + 2.1, boom(2.4, 38, 0.8, rng), "the bridge lands")
  for k in range(4):
    hit(T["rockfall"] + 1.6 + 0.35 * k, boom(0.9, 60 + 12 * k, 0.4, rng), f"rock lands {k + 1}")
  # The loop and the rolls: air over the wings.
  hit(
    s.layout["loop"]["start"],
    whoosh(s.layout["loop"]["seconds"], 0.35, rng, (-0.7, 0.7), 0.8),
    "loop",
  )
  hit(T["window"] - 0.75, whoosh(1.5, 0.3, rng, (0.6, -0.6), 1.2), "roll")
  # The cave: its air, then the light.
  bed(T["cave"], T["burst"] - T["cave"], lambda sec: hum(sec, 58, 0.1, 1.2, 0.4), "cave air")
  hit(T["burst"], boom(1.3, 44, 0.5, rng), "out of the cave")
  hit(T["boost"], whoosh(2.2, 0.55, rng, (0.0, 0.0), 2.4), "boost")
  hit(T["boost"], boom(1.0, 36, 0.4, rng), "boost thump")
