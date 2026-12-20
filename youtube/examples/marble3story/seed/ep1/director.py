"""SEED, episode 1, "Landfall": the film's shots, the Short cut from them, the titles and the sound.

Every time here is a bar of the score (the scene's `layout()` gives the marks in seconds), and every
place is measured from where the capsule came to rest in the dry run, along the robot's own forward
and left. `wide` is the film's 16:9 camera; a shot the Short uses also has a `tall` one for 9:16.

A film plan with `"edition": "v2"` is the second cut (`v2_shots`): the same story from the scan on,
reached in 16 bars instead of 32, with its own closing shot and no episode in its titles.
"""

import math
from dataclasses import replace
from typing import Any

import numpy as np
from shortkit.cine import Shot, Take, Tempo, Title, check, move, orbit, solve, when, whole
from shortkit.frames import FPS
from shortkit.sound import RATE, Stem

SEED = 1460
LOWPASS_HZ = 9000
FADE_OUT_S = 3.0
UP = np.array([0.0, 1.0, 0.0])
# The Short: bars 24 to 48 of the score, so the scan ring goes out on its drop, 16 s in.
SHORT_FROM_BAR = 24
# The second cut opens on the score's light build, bar 16: its scan is still on the drop, 32 s in, not 64.
V2_FROM_BAR = 16
# Authored motion the second cut runs at twice its pace; twice keeps the capsule's lights on the score's beat.
V2_FAST = ("legs", "unfold", "iris", "core")


class Stage:
  """The places the shots are framed on, read from the dry run's log and the scene's layout."""

  def __init__(self, log: list[dict[str, Any]], layout: dict[str, Any]):
    self.log, self.layout = log, layout
    self.tempo = Tempo(**layout["tempo"])
    self.T = layout["marks_s"]
    self.f = np.array(layout["forward"])
    self.l = np.array(layout["left"])
    self.ground = float(layout["ground"])
    self.site = np.array(log[-1]["site"])
    self.contact = np.array(layout["contact"])
    self.contact[1] = self.ground
    self.base = self.site - 2.1 * self.f
    self.mine = np.array(layout["mine"])
    self.block = np.array(layout["hero_block"])
    self.sign = np.array(log[-1]["sign"])
    self.sun = np.array([-0.62, 0.0, -0.7]) / math.hypot(0.62, 0.7)
    capsule = np.array([f["capsule"] for f in log])
    self.capsule = capsule
    self.head = np.array([f["head"] for f in log])

  def at(self, fw: float, lf: float, h: float, origin: np.ndarray | None = None) -> np.ndarray:
    """A point `fw` ahead of, `lf` to the left of and `h` above an origin on the ground (the capsule's rest by default)."""
    o = self.site if origin is None else origin
    return np.array([o[0], self.ground, o[2]]) + fw * self.f + lf * self.l + h * UP

  def angle(self, fw: float, lf: float) -> float:
    """The world angle (from +x towards +z) of a direction given as forward and left."""
    d = fw * self.f + lf * self.l
    return math.atan2(d[2], d[0])

  def frame(self, t: float) -> int:
    return min(len(self.log) - 1, max(0, round(t * FPS)))


WORLD = {"shadow": (88.0, 41.0, 88.0, 92.0), "aperture": 0.0}
# The scene keeps a lens setting until another shot changes it, so every shot states its bloom (the scene's own
# is 0.55). While the beam is on it is lower: at 0.55 the beam's glow hazed a third of the picture.
BLOOM, BEAM = 0.55, {**WORLD, "bloom": 0.3}


def near(
  o: np.ndarray, extent: float = 8.0, focus: float | None = None, aperture: float = 0.0013
) -> dict[str, Any]:
  """A close shot's settings: the sun's shadow map gathered on a small patch, and a lens opened on a focus distance."""
  aux: dict[str, Any] = {"shadow": (float(o[0]), float(o[1]), float(o[2]), extent)}
  return aux if focus is None else {**aux, "focus": focus, "aperture": aperture}


class Reel:
  """The film's shots in order, added a bar range at a time."""

  def __init__(self, s: Stage):
    self.s, self.shots = s, []

  def add(self, name: str, b0: float, b1: float, wide, tall=None, **kw: Any) -> None:
    bar = self.s.tempo.bar
    kw["aux"] = {"bloom": BLOOM, **kw.get("aux", {})}
    self.shots.append(Shot(name, bar(b0) if b0 else 0.0, bar(b1), wide, tall, **kw))


def intro(r: Reel) -> None:
  """A quiet world, and something arriving."""
  s, at, bar, K = r.s, r.s.at, r.s.tempo.bar, r.s.contact
  cap = lambda t: s.capsule[s.frame(t)]
  r.add(
    "sky",
    0,
    2.5,
    move(
      [
        (at(30, -30, 9), at(30, -30, 9) + 60 * (-0.22 * s.f + 0.84 * s.l + 0.22 * UP), 46),
        (at(27, -27, 8), at(0, 0, 3), 46),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "glint",
    2.5,
    5,
    # A push in on the glint: a sky that only tilts moved so little that the encoder gave QA one picture twice.
    move(
      [(at(-10, -14, 2.2), cap(bar(2.5)), 46), (at(-8.6, -12.4, 2.5), cap(bar(5)), 38)], "linear"
    ),
    aux=WORLD,
  )
  r.add(
    "approach",
    5,
    7.5,
    move(
      [(3.7 * s.sun + 0.9 * UP, (0, 0, 0), 30), (3.0 * s.sun + 0.3 * UP - 1.0 * s.l, (0, 0, 0), 30)]
    ),
    follow=lambda frame: s.capsule[min(len(s.capsule) - 1, frame)],
    aux={**WORLD, "focus": 3.4, "aperture": 0.0012},
  )
  r.add(
    "descent",
    7.5,
    9.5,
    # From the sun's side: seen from the other, the capsule was a dim crescent lost in the stars.
    move([(at(8, 9, 0.45), cap(bar(7.5)), 30), (at(7.4, 8.3, 0.5), cap(bar(9.5)), 30)], "linear"),
    aux=WORLD,
  )
  r.add(
    "touchdown",
    9.5,
    11.5,
    move(
      [(at(1.5, -1.5, 0.16, K), K + 0.42 * UP, 40), (at(1.6, -1.45, 0.2, K), cap(bar(11.2)), 40)]
    ),
    move(
      [
        (at(2.3, -0.7, 0.22, K), K + 0.55 * UP, 50),
        (at(2.4, -0.6, 0.28, K), cap(bar(11.2)) + 0.25 * UP, 50),
      ],
      "out",
    ),
    aux=near(K, 8, 2.1, 0.0011),
  )
  r.add(
    "dust",
    11.5,
    13.5,
    move(
      [(at(2.4, -1.2, 0.4), s.site + 0.38 * UP, 30), (at(2.0, -0.9, 0.42), s.site + 0.38 * UP, 30)]
    ),
    aux=near(s.site, 10, 2.5, 0.0010),
  )
  r.add(
    "stillness",
    13.5,
    16,
    move([(at(19.5, -25.5, 6.6), at(-2, 1, 2.5), 38), (at(16.5, -21.5, 6.0), at(-2, 1, 2.5), 38)]),
    aux=WORLD,
  )


def build(r: Reel) -> None:
  """It wakes, stands, opens."""
  s, at, site = r.s, r.s.at, r.s.site
  core = site + 0.8 * UP  # the core on its raised cradle
  r.add(
    "wake",
    16,
    17.5,
    move(
      [(at(2.5, -1.3, 0.45), site + 0.45 * UP, 28), (at(2.3, -1.15, 0.47), site + 0.45 * UP, 28)]
    ),
    move([(at(3.3, -0.8, 0.6), site + 0.5 * UP, 34), (at(3.1, -0.7, 0.6), site + 0.5 * UP, 34)]),
    aux=near(site, 8, 2.8),
  )
  r.add(
    "legs",
    17.5,
    19,
    move([(at(0.5, -2.2, 0.2), site + 0.45 * UP, 30), (at(0.7, -2.0, 0.26), site + 0.5 * UP, 30)]),
    move([(at(2.3, -0.5, 0.5), site + 0.5 * UP, 34), (at(2.4, -0.3, 0.55), site + 0.55 * UP, 34)]),
    aux=near(site, 8, 2.2),
  )
  r.add(
    "marking",
    19,
    20,
    move(
      [(at(1.32, 0.06, 0.74), at(0.36, 0, 0.69), 24), (at(1.22, 0.04, 0.73), at(0.36, 0, 0.69), 24)]
    ),
    aux=near(site, 8, 0.93, 0.002),
  )
  r.add(
    "hatch",
    20,
    21,
    move([(at(1.5, 0.5, 1.5), site + 0.75 * UP, 30), (at(1.3, 0.3, 1.35), site + 0.75 * UP, 30)]),
    aux=near(site, 8, 1.9),
  )
  r.add(
    "unfold",
    21,
    24,
    orbit(
      site + 0.5 * UP, (2.5, 2.2), (s.angle(1, 0.75), s.angle(1, -0.55)), (0.75, 0.55), (32, 32)
    ),
    orbit(site + 0.55 * UP, (3.0, 2.8), (s.angle(1, 0.5), s.angle(1, -0.3)), (1.0, 0.9), (36, 36)),
    aux=near(site, 8, 2.4),
  )
  r.add(
    "panel",
    24,
    26,
    move([(at(1.15, 0.5, 0.78), at(0, 0, 0.42), 26), (at(0.95, 0.62, 0.7), at(0, 0, 0.42), 26)]),
    aux=near(site, 8, 1.15, 0.0022),
  )
  r.add(
    "iris",
    26,
    28,
    move([(at(0.42, 0.06, 2.6), site + 0.3 * UP, 30), (at(0.3, 0.04, 1.75), site + 0.35 * UP, 30)]),
    move([(at(0.5, 0.06, 3.1), site + 0.3 * UP, 34), (at(0.36, 0.04, 2.3), site + 0.35 * UP, 34)]),
    aux=near(site, 8, 2.0, 0.0008),
  )
  r.add(
    "core",
    28,
    31,
    move([(at(1.3, -0.6, 0.86), core, 26), (at(0.9, -0.34, 0.84), core, 26)]),
    move([(at(1.9, -0.5, 0.95), core + 0.05 * UP, 30), (at(1.5, -0.3, 0.9), core + 0.05 * UP, 30)]),
    aux=near(site, 8, 1.2, 0.002),
  )
  r.add(
    "break",
    31,
    32,
    move([(at(0.66, 0.12, 0.9), core, 20), (at(0.6, 0.1, 0.89), core, 20)]),
    move([(at(1.2, 0.1, 0.95), core, 26), (at(1.1, 0.08, 0.94), core, 26)]),
    aux=near(site, 8, 0.66, 0.003),
  )


def gather(r: Reel) -> None:
  """The drop's first half: the scan, the first block, the hills letting go."""
  s, at, site, base = r.s, r.s.at, r.s.site, r.s.base
  crown = base + 19.5 * UP
  r.add(
    "scan",
    32,
    33.5,
    move([(at(-14, -18, 9), at(0, 0, 0.5), 50), (at(-20, -26, 22), at(2, 2, 0), 50)]),
    move([(at(-12, -15, 14), at(1, 1, 0), 62), (at(-17, -21, 30), at(2, 2, 0), 62)]),
    aux=WORLD,
  )
  toward = (site - s.block) * np.array([1, 0, 1])
  toward /= np.linalg.norm(toward)
  side = np.cross(UP, toward)
  r.add(
    "block",
    33.5,
    35.5,
    move(
      [
        (s.block - 5.5 * toward + 1.6 * side + 5.0 * UP, s.block + 6 * toward - 1.0 * UP, 40),
        (s.block - 6.0 * toward + 1.8 * side + 5.6 * UP, s.block + 5 * toward + 2.0 * UP, 40),
      ]
    ),
    move(
      [
        (s.block - 6.5 * toward + 0.8 * side + 6.0 * UP, s.block + 5 * toward, 50),
        (s.block - 7.0 * toward + 0.9 * side + 6.6 * UP, s.block + 4 * toward + 3.0 * UP, 50),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "trickle",
    35.5,
    37,
    move([(at(8, 10, 2.0), at(-10, -14, 8), 50), (at(8.6, 10.6, 2.2), at(-10, -14, 9), 50)]),
    aux=WORLD,
  )
  r.add(
    "flood",
    37,
    40,
    orbit(base + 9 * UP, (47, 41), (s.angle(-0.5, -1), s.angle(0.25, -1)), (15, 11), (40, 40)),
    orbit(base + 11 * UP, (62, 56), (s.angle(-0.5, -1), s.angle(0.1, -1)), (20, 16), (46, 46)),
    aux=WORLD,
  )
  r.add(
    "stream",
    40,
    42,
    move([(at(15, 11, 8.5), crown - 2 * UP, 52), (at(13, 9.5, 9.5), crown - 2 * UP, 52)]),
    aux=WORLD,
  )
  r.add(
    "under",
    42,
    44,
    orbit(
      base, (2.6, 2.6), (s.angle(1, -0.6), s.angle(1, 0.2)), (1.0, 1.1), (62, 62), look=(0, 19.5, 0)
    ),
    aux=WORLD,
  )


def assemble(r: Reel) -> None:
  """The drop's second half: the robot, from the feet up."""
  s, at, base = r.s, r.s.at, r.s.base
  chest = base + 0.8 * s.f + 10.6 * UP
  head = base + 0.4 * s.f + 13.3 * UP
  r.add(
    "feet",
    44,
    46,
    move(
      [
        (at(7.5, -3.2, 1.3, base), at(0.6, 0, 0.9, base), 30),
        (at(6.8, -2.6, 1.6, base), at(0.6, 0, 1.5, base), 30),
      ]
    ),
    move(
      [
        (at(9.0, -1.6, 1.6, base), at(0.6, 0, 2.0, base), 40),
        (at(8.2, -1.2, 2.0, base), at(0.6, 0, 2.6, base), 40),
      ]
    ),
    aux=near(base, 14),
  )
  r.add(
    "legs_rise",
    46,
    49,
    move(
      [
        (at(6.0, 2.6, 0.8, base), at(0, 0, 1.6, base), 44),
        (at(5.4, 2.2, 3.6, base), at(0, 0, 5.0, base), 44),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "helix",
    49,
    52,
    move(
      [
        (at(-3, 24, 11, base), at(0, 0, 9.5, base), 50),
        (at(1, 23, 12, base), at(0, 0, 9.5, base), 50),
      ]
    ),
    move(
      [
        (at(-3, 30, 11, base), at(0, 0, 11.5, base), 62),
        (at(1, 29, 12, base), at(0, 0, 12, base), 62),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "chest",
    52,
    54,
    move([(at(9.5, -3.5, 11.2, base), chest, 30), (at(8.3, -2.8, 11.2, base), chest, 30)]),
    aux=WORLD,
  )
  r.add(
    "above",
    54,
    56,
    move(
      [
        (at(1.6, 1.2, 15.0, base), at(0, 0, 2, base), 62),
        (at(1.2, 0.9, 14.6, base), at(0, 0, 2, base), 62),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "arms",
    56,
    59,
    orbit(
      base + 8.6 * UP,
      (12.5, 10.5),
      (s.angle(1, 0.7), s.angle(1, -0.45)),
      (-1.4, 0.2),
      (42, 42),
      look=(0, 0.6, 0),
    ),
    orbit(
      base + 7.6 * UP,
      (20, 18),
      (s.angle(1, 0.5), s.angle(1, -0.3)),
      (-2.0, -1.0),
      (44, 44),
      look=(0, 0.4, 0),
    ),
    aux=WORLD,
  )
  lance = base - 2.6 * s.l + 0.4 * s.f + 5.6 * UP
  r.add(
    "lance",
    59,
    61.5,
    move(
      [
        (at(6.5, -7.8, 6.6, base), lance + 0.4 * UP, 36),
        (at(5.8, -7.2, 7.2, base), lance + 0.8 * UP, 36),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "head",
    61.5,
    64,
    move(
      [
        (at(10.0, 1.6, 12.4, base), head - 1.0 * UP, 38),
        (at(6.0, 0.9, 12.9, base), head - 0.1 * UP, 36),
      ]
    ),
    move(
      [(at(13, 1.4, 6.5, base), base + 8.4 * UP, 44), (at(9, 0.8, 9.0, base), base + 10.5 * UP, 44)]
    ),
    aux=WORLD,
  )


def breakdown(r: Reel) -> None:
  """The crown lets go; the sign; it wakes."""
  s, at, base, sign, bar = r.s, r.s.at, r.s.base, r.s.sign, r.s.tempo.bar
  bowed = s.head[s.frame(bar(71))]
  r.add(
    "release",
    64,
    67,
    move(
      [
        (at(30, -16, 9, base), at(0, 0, 11, base), 52),
        (at(33, -18, 10, base), at(0, 0, 9.5, base), 52),
      ]
    ),
    move(
      [
        (at(36, -14, 10, base), at(0, 0, 12, base), 64),
        (at(39, -16, 11, base), at(0, 0, 11, base), 64),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "rain",
    67,
    68.5,
    move([(at(6, -9, 0.8), at(-6, 10, 7), 50), (at(6.4, -9.6, 0.9), at(-6, 10, 7.4), 50)]),
    aux=WORLD,
  )
  r.add(
    "sign",
    68.5,
    71,
    move(
      [
        (sign + 10.5 * s.f - 0.9 * UP + 0.8 * s.l, sign, 44),
        (sign + 9.0 * s.f - 0.6 * UP, sign, 44),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "inert",
    71,
    72,
    move(
      [
        (bowed + 7.2 * s.f + 1.2 * s.l - 1.6 * UP, bowed - 0.3 * UP, 30),
        (bowed + 6.6 * s.f + 1.1 * s.l - 1.5 * UP, bowed - 0.3 * UP, 30),
      ]
    ),
    move(
      [
        (bowed + 8.2 * s.f + 0.6 * s.l - 1.6 * UP, bowed - 0.8 * UP, 36),
        (bowed + 7.6 * s.f + 0.5 * s.l - 1.5 * UP, bowed - 0.8 * UP, 36),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "power",
    72,
    74,
    move(
      [
        (at(10.5, -3.2, 2.0, base), at(0, 0, 8.6, base), 46),
        (at(9.8, -2.8, 2.6, base), at(0, 0, 9.2, base), 46),
      ]
    ),
    move(
      [
        (at(15, -2.0, 2.6, base), at(0, 0, 7.6, base), 50),
        (at(14, -1.6, 3.4, base), at(0, 0, 8.0, base), 50),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "hand",
    74,
    76,
    move(
      [
        (at(9.5, 6.5, 11.5, base), at(1.5, 2.2, 11.2, base), 34),
        (at(8.8, 6.0, 11.7, base), at(1.5, 2.2, 11.2, base), 34),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "lance_look",
    76,
    77.5,
    move(
      [
        (at(9.5, 3.6, 11.0, base), at(1.0, -1.6, 10.8, base), 38),
        (at(8.8, 3.2, 11.2, base), at(1.0, -1.6, 10.8, base), 38),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "hero",
    77.5,
    79,
    move(
      [(at(17.5, 12.4, 2.3), at(-1.0, 4.5, 5.6), 38), (at(16.6, 11.6, 2.5), at(-1.0, 4.5, 5.6), 38)]
    ),
    move(
      [(at(32, 5.2, 16.5), at(-2.0, 5.2, 5.2), 52), (at(31, 5.2, 16.0), at(-2.0, 5.2, 5.2), 52)]
    ),
    aux=WORLD,
  )
  r.add(
    "aim",
    79,
    80,
    move(
      [
        (at(9.5, -4.4, 8.0, base), at(0.6, -2.2, 10.2, base), 34),
        (at(8.8, -4.0, 8.3, base), at(0.6, -2.2, 10.2, base), 34),
      ]
    ),
    move(
      [
        (at(8.0, -7.5, 4.0, base), at(2.0, -1.5, 9.0, base), 46),
        (at(7.4, -7.0, 4.4, base), at(2.0, -1.5, 9.4, base), 46),
      ]
    ),
    aux=WORLD,
  )


def drive(r: Reel) -> None:
  """The first cut."""
  s, at, base, M = r.s, r.s.at, r.s.base, r.s.mine
  mid = 0.5 * (base + M) * np.array([1, 0, 1]) + (s.ground + 7.5) * UP
  r.add(
    "fire",
    80,
    82,
    move([(mid - 26 * s.l - 1.5 * UP, mid, 50), (mid - 24 * s.l - 1.0 * UP, mid, 50)]),
    move(
      [
        (at(2.0, -15, 3.5, base), at(8.0, 0, 9.0, base), 58),
        (at(2.6, -14.4, 3.8, base), at(8.0, 0, 9.0, base), 58),
      ]
    ),
    aux=BEAM,
  )
  r.add(
    "impact",
    82,
    84,
    # High and wide of the beam: 3.6 m from it, its glow hazed a fifth of the picture.
    move(
      [
        (M - 7.0 * s.f + 6.5 * s.l + 4.0 * UP, M - 1.0 * UP, 40),
        (M - 6.2 * s.f + 5.8 * s.l + 4.3 * UP, M - 1.2 * UP, 40),
      ]
    ),
    aux=BEAM,
  )
  r.add(
    "shoulder",
    84,
    86.5,
    move(
      [(at(-4.6, 3.6, 13.6, base), M - 1.0 * UP, 38), (at(-3.8, 3.2, 13.4, base), M - 1.5 * UP, 36)]
    ),
    aux=BEAM,
  )
  r.add(
    "tumble",
    86.5,
    88.5,
    move(
      [
        (M + 5.0 * s.f + 1.0 * s.l + 6.0 * UP, M - 13 * s.f - 2.0 * UP, 56),
        (M + 4.2 * s.f + 0.6 * s.l + 6.6 * UP, M - 13 * s.f - 2.0 * UP, 56),
      ]
    ),
    aux=BEAM,
  )
  r.add(
    "ore",
    88.5,
    91,
    move(
      [
        (M - 5.0 * s.f - 2.8 * s.l + 2.4 * UP, M - 2.4 * UP, 36),
        (M - 4.2 * s.f - 2.2 * s.l + 2.6 * UP, M - 2.8 * UP, 36),
      ]
    ),
    aux=BEAM,
  )
  r.add(
    "claim",
    91,
    94,
    move(
      [(at(16.5, 10.5, 2.6), at(-1.0, 4.6, 6.0), 40), (at(15.0, 9.5, 3.0), at(-1.0, 4.6, 6.2), 40)]
    ),
    move(
      [(at(31.5, 5.2, 16.5), at(-2.0, 5.2, 5.4), 52), (at(30.5, 5.2, 16.0), at(-2.0, 5.2, 5.4), 52)]
    ),
    aux=BEAM,
  )
  r.add(
    "deep",
    94,
    96,
    move(
      [
        (M - 3.6 * s.f + 0.6 * s.l + 2.0 * UP, M - 3.0 * UP, 30),
        (M - 3.0 * s.f + 0.4 * s.l + 2.2 * UP, M - 3.2 * UP, 30),
      ]
    ),
    aux=BEAM,
  )


def outro(r: Reel) -> None:
  """Something answers."""
  s, at, base, M = r.s, r.s.at, r.s.base, r.s.mine
  head = base + 0.4 * s.f + 13.3 * UP
  r.add(
    "answer",
    96,
    98.5,
    move(
      [
        (M - 6.5 * s.f + 2.0 * s.l + 2.6 * UP, M - 2.6 * UP, 38),
        (M - 9.5 * s.f + 2.6 * s.l + 3.4 * UP, M - 2.4 * UP, 38),
      ]
    ),
    aux=WORLD,
  )
  r.add(
    "ring",
    98.5,
    101.5,
    move([(at(27, -21, 21), at(9, 3, 0), 46), (at(29, -23, 24), at(9, 3, 0), 46)]),
    aux=WORLD,
  )
  r.add(
    "visor",
    101.5,
    104,
    move([(at(5.6, 3.4, 12.8, base), head, 30), (at(4.4, 2.4, 13.2, base), head + 0.1 * UP, 30)]),
    aux=WORLD,
  )
  r.add(
    "last",
    104,
    110,
    move(
      [
        (at(16, 6, 3), at(0, 2, 6), 40),
        (at(26, -8, 12), at(-2, 4, 9), 43),
        (at(42, -24, 26), at(-4, 6, 12), 46),
      ]
    ),
    aux=WORLD,
  )


def shots(s: Stage) -> list[Shot]:
  """The film, shot by shot, a section of the score at a time."""
  r = Reel(s)
  for section in (intro, build, gather, assemble, breakdown, drive, outro):
    section(r)
  check(r.shots)
  return r.shots


def v2_shots(s: Stage) -> list[Shot]:
  """The second cut's shots: the film's, with the arrival and the unfolding re-ranged and three of its own.

  A shot named `unfilmed` is scene time the cut passes over; the takes leave it out.
  """
  at, bar, f, l, site, base = s.at, s.tempo.bar, s.f, s.l, s.site, s.base
  film = shots(s)
  first = {x.name: x for x in film}
  r = Reel(s)

  def keep(shot: str, b0: float, b1: float, **change: Any) -> None:
    r.shots.append(replace(first[shot], start=bar(b0) if b0 else 0.0, end=bar(b1), **change))

  def skip(b0: float, b1: float) -> None:
    keep("sky", b0, b1, name=f"unfilmed {b0:g}")

  skip(0, 3)
  # From the hill the capsule will later be seen from, small, on this floor: the place and its sky first.
  r.add(
    "world",
    3,
    5,
    move(
      [
        (at(19.5, -25.5, 6.6), at(-6, 9, 13.5), 50),
        (at(17.3, -22.6, 6.2), at(-5.4, 8.4, 11.5), 50),
      ]
    ),
    aux=WORLD,
  )
  skip(5, 6)
  keep("approach", 6, 7.5)
  skip(7.5, 9.5)
  keep("touchdown", 9.5, 11.5)
  skip(11.5, 14.5)
  keep("stillness", 14.5, 16)
  keep("wake", 16, 17)
  keep("legs", 17, 19)
  # Facing the hull's marking while the seams light and the hatch swings back above it: four seconds with the
  # whole of it in frame. From 12 degrees up, not along its normal (31): from there the sun's glint sat on the text.
  mark = at(0.37, 0, 0.7)
  out = 0.978 * f + 0.208 * UP
  r.add(
    "marking",
    19,
    21,
    move([(mark + 0.92 * out - 0.07 * l, mark, 24), (mark + 0.76 * out + 0.03 * l, mark, 24)]),
    aux=near(site, 8, 0.84, 0.0016),
  )
  keep("unfold", 21, 24)
  skip(24, 26)
  keep("iris", 26, 28)
  keep("core", 28, 31)
  keep("break", 31, 32)
  r.shots += [x for x in film if x.start > bar(31.5) and x.name != "last"]
  # Straight back and up with the lens held on one direction, 4 degrees above level: the ground slides away
  # and the sky holds still (8 px in 8.7 s, its own wheel), which is what tells an eye it is far.
  way = math.cos(math.radians(4)) * (-0.906 * f + 0.423 * l) + math.sin(math.radians(4)) * UP
  back = [at(15.4, -7.2, 6.0, base), at(43.5, -20.3, 20.0, base)]
  r.add("last", 104, 110, move([(p, p + 30 * way, 58) for p in back]), aux=WORLD)
  check(r.shots)
  return r.shots


def v2_cut(film: list[Shot]) -> list[Take]:
  """The second cut: every shot that is filmed, whole, the capsule's slow mechanisms at twice their pace."""
  return [
    Take(x.name, x.start, x.end, 2.0 if x.name in V2_FAST else 1.0)
    for x in film
    if not x.name.startswith("unfilmed")
  ]


def short_cut(s: Stage) -> list[Take]:
  """The Short: the same shots, in story order, trimmed and some run faster; 48 s on bars 24 to 48 of the score."""
  bar = s.tempo.bar
  return [
    # The capsule is in the first picture: 0.4 s before the landing the Short opened on empty ground.
    Take("touchdown", bar(10) - 0.1, bar(10) + 2.9),
    Take("wake", bar(16), bar(16) + 1.0),
    Take("legs", bar(17.5), bar(19), 1.5),
    Take("unfold", bar(21), bar(24), 2.0),
    Take("iris", bar(26) + 1.0, bar(28), 1.5),
    Take("core", bar(28), bar(31), 2.0),
    Take("break", bar(31), bar(32)),
    Take("scan", bar(32), bar(33.5)),
    Take("block", bar(34) - 0.5, bar(35.5), 1.25),
    Take("flood", bar(37), bar(40), 2.0),
    Take("feet", bar(44), bar(46), 2.0),
    Take("helix", bar(49), bar(52), 2.0),
    Take("arms", bar(56), bar(59), 2.0),
    Take("lance", bar(60.5), bar(61.5), 2.0),
    Take("head", bar(61.5), bar(64), 2.0),
    Take("release", bar(64), bar(64) + 1.2),
    Take("power", bar(72), bar(74), 1.6),
    Take("hero", bar(77.5), bar(77.5) + 2.5),
    Take("aim", bar(79) + 0.5, bar(80)),
    Take("fire", bar(80), bar(80) + 2.0),
    Take("claim", bar(91), bar(91) + 2.0),
  ]


def camera(log: list[dict[str, Any]], layout: dict[str, Any], cut: str) -> dict[str, Any]:
  s = Stage(log, layout)
  edition = layout.get("edition")
  if edition not in (None, "v2") or (edition and cut != "film"):
    raise ValueError(f"no {edition!r} edition of the {cut}")
  film = v2_shots(s) if edition else shots(s)
  if cut == "film":
    # No fade in: the first pictures of a fade from black are the same black, and the score starts at once.
    cam = solve(film, v2_cut(film) if edition else whole(film), "wide", (0.0, FADE_OUT_S))
  else:
    cam = solve(film, short_cut(s), "tall", (0.0, 0.5))
  seconds = len(cam["pos"]) / FPS
  events = {
    name: round(t, 3)
    for name in ("land", "scan", "built", "fire", "answer")
    if (t := when(cam, s.T[name])) is not None
  }
  cam["events_s"] = {**events, "card": round(seconds - (FADE_OUT_S if cut == "film" else 0.5), 3)}
  from_bar = SHORT_FROM_BAR if cut == "short" else V2_FROM_BAR if edition else None
  cam["music_start_s"] = 0.0 if from_bar is None else round(s.tempo.bar(from_bar), 3)
  return cam


def titles(cam: dict[str, Any], layout: dict[str, Any], cut: str) -> list[Title]:
  seconds = len(cam["pos"]) / FPS
  sky, music = "SKY  ESO / S. BRUNIER", "MUSIC  “ALL FOR SCIENCE”  TEKNOAXE  CC BY 4.0"
  # The credits are asked for by the sky's and the score's licences: small, but meant to be read.
  small = {"align": "centre", "fill": (232, 234, 244), "shadow": 0.85, "alpha": 1.0}
  left = {**small, "align": "left"}
  credits = [
    Title(sky, seconds - 7.4, seconds - 1.2, 0.0605, 0.895, 0.0165, tracking=0.12, **left),
    Title(music, seconds - 7.4, seconds - 1.2, 0.0605, 0.928, 0.0165, tracking=0.12, **left),
  ]
  if layout.get("edition"):
    # A film on its own: where it is (an invented rock among Jupiter's trojans, at their real distance), then the
    # two credits the licences ask for. No series, no episode, no closing line.
    where = "JUPITER TROJAN  ·  778 MILLION KM FROM THE SUN"
    # Both lines in the credits' white: over sunlit ground the series' pink was as light as the ground itself.
    return [
      Title("ASTEROID M3-327", 0.7, 6.3, 0.06, 0.805, 0.036, tracking=0.5, shadow=0.8, alpha=1.0),
      Title(where, 1.3, 6.3, 0.0612, 0.882, 0.0195, tracking=0.3, **left),
      *credits,
    ]
  if cut == "film":
    end = {"tracking": 0.6, "shadow": 0.7}
    return [
      Title("SEED", 1.6, 7.2, 0.06, 0.80, 0.060, tracking=0.55, shadow=0.5),
      Title(
        "EPISODE ONE   LANDFALL",
        2.4,
        7.2,
        0.062,
        0.885,
        0.017,
        tracking=0.5,
        fill=(255, 61, 139),
        shadow=0.6,
      ),
      # The closing lines sit where the opening title did, left of the robot the camera pulls back from.
      Title("END OF EPISODE ONE", seconds - 9.0, seconds - 1.2, 0.06, 0.835, 0.020, **end),
      *credits,
    ]
  # A Short's top and bottom fifths are under the feed's own buttons and captions: the lines sit inside them.
  return [
    Title(
      "SEED  ·  EPISODE ONE",
      seconds - 5.0,
      seconds - 0.3,
      0.5,
      0.112,
      0.014,
      align="centre",
      tracking=0.4,
      shadow=0.7,
    ),
    Title(sky, seconds - 5.0, seconds - 0.3, 0.5, 0.775, 0.0115, tracking=0.18, **small),
    Title(music, seconds - 5.0, seconds - 0.3, 0.5, 0.797, 0.0115, tracking=0.1, **small),
  ]


# ---- Sound: restrained design under the score, synthesised and placed on the scene's own moments.


def _env(n: int, attack: float, release: float) -> np.ndarray:
  t = np.arange(n) / RATE
  return np.minimum(1.0, t / max(attack, 1e-4)) * np.exp(-np.maximum(0.0, t - attack) / release)


def _stereo(y: np.ndarray, pan: float = 0.0) -> np.ndarray:
  left, right = math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4)
  return np.stack([y * left, y * right], axis=1).astype(np.float32)


def thud(seconds: float, freq: float, gain: float, rng: np.random.Generator) -> np.ndarray:
  """A soft, low impact: a sine that falls in pitch, with a breath of filtered noise on its front."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  tone = np.sin(2 * np.pi * freq * (t + 0.35 * np.exp(-t / 0.05) * 0.05))
  noise = np.convolve(rng.standard_normal(n), np.ones(48) / 48, mode="same") * np.exp(-t / 0.03)
  return _stereo((tone * _env(n, 0.004, seconds / 4) + 1.5 * noise) * gain)


def whoosh(
  seconds: float,
  gain: float,
  rng: np.random.Generator,
  pan: tuple[float, float] = (0.0, 0.0),
  bright: float = 1.0,
) -> np.ndarray:
  """Moving air: noise through a band that rises and falls, swelling to its middle."""
  n = round(seconds * RATE)
  noise = rng.standard_normal(n)
  u = np.arange(n) / n
  # A one-pole low-pass whose corner sweeps: cheap, and smooth enough for air.
  corner = (300 + 2600 * bright * np.sin(np.pi * u) ** 2) / RATE
  y = np.zeros(n)
  acc = 0.0
  k = 1 - np.exp(-2 * np.pi * corner)
  for i in range(n):
    acc += k[i] * (noise[i] - acc)
    y[i] = acc
  y *= np.sin(np.pi * u) ** 1.5 * gain * 3
  p = pan[0] + (pan[1] - pan[0]) * u
  return np.stack(
    [y * np.cos((p + 1) * np.pi / 4), y * np.sin((p + 1) * np.pi / 4)], axis=1
  ).astype(np.float32)


def tone(
  seconds: float,
  freq: float,
  gain: float,
  attack: float = 0.01,
  glide: float = 0.0,
  partial: float = 0.3,
) -> np.ndarray:
  """A plain synthetic note, optionally gliding up: lights, servos, the core."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  f = freq * (1 + glide * t / seconds)
  phase = 2 * np.pi * np.cumsum(f) / RATE
  y = np.sin(phase) + partial * np.sin(2 * phase) + 0.5 * partial * np.sin(3.01 * phase)
  return _stereo(y * _env(n, attack, seconds / 3.5) * gain)


def servo(seconds: float, gain: float, low: float = 180.0, high: float = 420.0) -> np.ndarray:
  """A small motor: a buzzing tone that runs up, holds and stops."""
  n = round(seconds * RATE)
  t = np.arange(n) / RATE
  u = t / seconds
  f = low + (high - low) * np.minimum(1.0, u * 3)
  phase = 2 * np.pi * np.cumsum(f) / RATE
  y = np.sign(np.sin(phase)) * 0.25 + np.sin(phase) * 0.6
  env = np.minimum(1, u * 20) * np.minimum(1, (1 - u) * 14)
  return _stereo(np.convolve(y, np.ones(24) / 24, mode="same") * env * gain)


def sounds(
  stem: Stem,
  log: list[dict[str, Any]],
  layout: dict[str, Any],
  cam: dict[str, Any],
  rng: np.random.Generator,
) -> None:
  """Each sound is placed where the cut shows its moment, and left out where the cut skips it.

  A sound that lasts (`bed`) is made as long as the cut shows its stretch of the scene, so the Short's
  faster passages get shorter sounds, not the film's laid over the next shot.
  """
  s = Stage(log, layout)
  T, bar, beat = s.T, s.tempo.bar, s.tempo.beat_s
  steps = np.array(cam["scene_frame"])

  def hit(scene_s: float, clip: np.ndarray, name: str) -> None:
    t = when(cam, scene_s)
    if t is not None:
      stem.put(round(t * FPS), clip, name)

  def bed(scene_s: float, seconds: float, make, name: str) -> None:
    t = when(cam, scene_s)
    if t is None:
      return
    end = int(np.searchsorted(steps, round((scene_s + seconds) * FPS))) / FPS
    stem.put(round(t * FPS), make(max(0.25, end - t)), name)

  # The capsule's pass is under its shot in space, which the second cut joins a bar later.
  passing = (6, 3.0) if layout.get("edition") else (5, 4.5)
  bed(
    bar(passing[0]),
    passing[1],
    lambda sec: whoosh(sec, 0.2, rng, (-0.6, 0.5), 0.7),
    "the capsule passes",
  )
  hit(T["land"], thud(0.9, 70, 1.0, rng), "touchdown")
  hit(T["land"] + 0.02, whoosh(1.1, 0.25, rng, (0.0, 0.0), 1.6), "dust")
  # The second touch of the ground, found where the capsule's fall turns again in the dry run.
  y = s.capsule[:, 1]
  f0, f1 = s.frame(T["land"] + 0.3), s.frame(T["settle"])
  again = [
    i
    for i in range(f0 + 1, f1 - 1)
    if y[i] < y[i - 1] and y[i] <= y[i + 1] and y[i - 12] - y[i] > 0.05
  ]
  for k, i in enumerate(again[:2]):
    hit(i / FPS, thud(0.5, 85 + 10 * k, 0.5 / (k + 1), rng), f"bounce {k + 1}")
  for k in range(6):
    hit(T["wake"] + k * beat, tone(0.14, 1320, 0.1, 0.002), "status light")
  bed(T["wake"] + beat, T["stand"] - T["wake"] - 1.2, lambda sec: servo(sec, 0.12), "legs")
  hit(T["stand"] - 0.25, thud(0.35, 120, 0.4, rng), "stands")
  bed(T["unfold"], 1.6, lambda sec: servo(sec, 0.1, 240, 520), "hatch")
  for k in range(6):
    start = (
      T["unfold"]
      + s.tempo.bar_s
      + (T["open_done"] - T["unfold"] - s.tempo.bar_s) * (k * 0.14) / (1 + 0.14 * 5)
    )
    hit(start + 0.9, thud(0.3, 150 + 14 * k, 0.3, rng), f"panel {k + 1}")
  bed(T["iris"], 1.8, lambda sec: servo(sec, 0.09, 300, 700), "iris")
  bed(T["iris"] + 1.5, 5.5, lambda sec: tone(sec, 196, 0.2, sec / 3, 0.5, 0.2), "the core rises")
  bed(T["scan"], 5.0, lambda sec: whoosh(sec, 0.4, rng, (0.0, 0.0), 2.2), "scan ring")
  hit(T["scan"], tone(2.4, 98, 0.5, 0.004, -0.3, 0.5), "scan pulse")
  hit(T["first"] - 0.5, tone(1.6, 520, 0.14, 0.4, 0.4), "first block")
  bed(
    T["flood"],
    T["build"] - T["flood"],
    lambda sec: whoosh(sec, 0.3, rng, (-0.7, 0.7), 1.0),
    "the hills let go",
  )
  bed(
    T["build"],
    T["built"] - T["build"],
    lambda sec: whoosh(sec, 0.24, rng, (0.7, -0.7), 1.4),
    "the helix",
  )
  hit(T["built"] - 0.1, thud(1.2, 55, 0.9, rng), "the last voxel")
  bed(T["release"], 4.0, lambda sec: whoosh(sec, 0.3, rng, (0.0, 0.0), 0.6), "the crown lets go")
  for k in range(7):
    hit(
      T["release"] + 3.2 + 0.55 * k + 0.2 * rng.random(),
      thud(0.6, 60 + 30 * rng.random(), 0.34, rng),
      f"a block lands {k + 1}",
    )
  bed(T["power"], 3.0, lambda sec: tone(sec, 110, 0.42, sec / 5, 1.0, 0.45), "power")
  hit(T["power"] + 0.05, tone(0.5, 880, 0.2, 0.003), "visor")
  bed(T["look"], 2.2, lambda sec: servo(sec, 0.09, 150, 300), "arm")
  bed(T["aim"], T["fire"] - T["aim"] - 0.4, lambda sec: servo(sec, 0.12, 120, 380), "aim")
  bed(T["fire"] - 2.6, 2.6, lambda sec: tone(sec, 220, 0.3, sec * 0.85, 1.6, 0.4), "charge")
  hit(T["fire"], thud(1.4, 48, 1.0, rng), "the beam fires")
  bed(
    T["fire"], T["answer"] - T["fire"], lambda sec: whoosh(sec, 0.16, rng, (0.2, 0.4), 2.6), "beam"
  )
  for k in range(22):
    hit(
      T["fire"] + 1.2 + 1.35 * k + 0.5 * rng.random(),
      thud(0.45, 70 + 40 * rng.random(), 0.3, rng),
      f"rock falls {k + 1}",
    )
  bed(T["answer"], 7.0, lambda sec: tone(sec, 73.4, 0.5, sec / 6, 0.0, 0.6), "the answer")
  bed(
    T["answer"] + 2.5 * s.tempo.bar_s,
    9.0,
    lambda sec: whoosh(sec, 0.3, rng, (0.5, -0.5), 1.2),
    "the gold ring",
  )
