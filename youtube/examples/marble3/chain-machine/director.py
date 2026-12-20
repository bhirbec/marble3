"""The chain-reaction machine's director (#1440): its events, its camera, its captions and its sounds.

The subject is the simulation's own state: the median of the four chain balls (one straggler cannot
drag the frame), then the flood marbles' centre once the tray tips. Offsets ease between keys timed
on the simulation's events. Same dry run in, same camera out.
"""

from typing import Any

import numpy as np
from shortkit.frames import FPS, Text, gauss, smoothstep
from shortkit.sound import Stem, click, impacts

SEED = 1440
LOWPASS_HZ = 7000
LANDED, BEAT_S = 0.8, 0.5  # the card starts BEAT_S after this share of the marbles is below 1.2 m
CARD_S = 2.0
OPENING = np.array([-1.9, 10.0, 0.0])  # wrecking ball, shelf and the first pegs in one frame


def first(frames, cond):
  return next(i for i, f in enumerate(frames) if cond(f))


def events(log: list[dict[str, Any]]) -> dict[str, Any]:
  c0 = log[0]["chain"][0][0]
  s0 = log[0]["spinner"]
  return {
    "hit": first(log, lambda f: abs(f["chain"][0][0] - c0) > 0.01),
    "spinner": first(log, lambda f: abs(f["spinner"] - s0) > 0.05),
    "tip": first(log, lambda f: f["tray"] < -0.05),
    "first_out": first(log, lambda f: min(p[1] for p in f["flood"]) < 3.0),
    "marbles_out_at_card": None,
  }


def camera(log: list[dict[str, Any]]) -> dict[str, Any]:
  ev = events(log)
  # The card waits for the flood: most marbles down the stairs, then a short beat.
  landed = first(
    log[ev["tip"] :], lambda f: sum(p[1] < 1.2 for p in f["flood"]) >= LANDED * len(f["flood"])
  )
  card = ev["tip"] + landed + round(BEAT_S * FPS)
  n = card + round(CARD_S * FPS)
  if n > len(log):
    raise ValueError(f"the dry run has {len(log)} frames, the camera needs {n}")
  ev["marbles_out_at_card"] = sum(p[1] < 3.0 for p in log[card]["flood"])

  subject = np.zeros((n, 3))
  for i in range(n):
    chain = np.median(np.array(log[i]["chain"]), axis=0)
    chain[2] = 0.0
    flood = np.array(log[i]["flood"]).mean(axis=0)
    u = smoothstep((i - ev["hit"]) / 30)
    s = OPENING * (1 - u) + chain * u
    w = smoothstep((i - ev["tip"]) / 40)
    subject[i] = s * (1 - w) + flood * w
  subject = gauss(subject, 0.3 * FPS)

  t_spin, t_tip = ev["spinner"] / FPS, ev["tip"] / FPS
  # (time s, offset from subject, look lead, fov)
  keys = [
    (0.0, (0.2, 0.3, 10.5), (0.0, -0.2, 0.0), 42),
    (t_spin - 0.6, (0.3, 0.4, 9.6), (0.0, -0.3, 0.0), 42),
    (t_tip, (0.4, 0.6, 9.4), (0.0, -0.4, 0.0), 42),
    (t_tip + 1.0, (1.8, 1.5, 7.4), (0.0, -0.5, 0.9), 44),
    (n / FPS, (2.3, 1.9, 7.0), (0.0, -0.5, 1.1), 44),
  ]
  pos, look, fov = [], [], []
  for i in range(n):
    t = i / FPS
    j = max(k for k in range(len(keys)) if keys[k][0] <= t)
    a, b = keys[j], keys[min(j + 1, len(keys) - 1)]
    u = smoothstep((t - a[0]) / (b[0] - a[0])) if b[0] > a[0] else 0.0
    off = np.array(a[1]) * (1 - u) + np.array(b[1]) * u
    lead = np.array(a[2]) * (1 - u) + np.array(b[2]) * u
    s = subject[i]
    pos.append([round(float(v), 4) for v in s + off])
    look.append([round(float(v), 4) for v in s + lead])
    fov.append(round(a[3] * (1 - u) + b[3] * u, 3))
  ev_s = {k: round(v / FPS, 3) for k, v in ev.items() if k != "marbles_out_at_card"}
  ev_s["card"] = round(card / FPS, 3)
  return {"pos": pos, "look": look, "fov": fov, "events": ev, "events_s": ev_s}


def texts(log: list[dict[str, Any]], cam: dict[str, Any], card: float) -> list[Text]:
  ev_s = cam["events_s"]
  marbles = len(log[0]["flood"])
  return [
    Text(f"1 swing. {marbles} marbles.", -0.12, 1.9, y=0.13, size=92),
    Text(
      "Pegs, spinner, chute:\nall real Bullet physics", 2.0, ev_s["tip"] - 0.15, y=0.78, size=56
    ),
    Text("Jackpot!", ev_s["first_out"], card, y=0.14, size=150, fill=(255, 212, 59)),
  ]


def sounds(stem: Stem, log: list[dict[str, Any]], cam: dict[str, Any], rng: np.random.Generator):
  ev = cam["events"]
  n = len(cam["pos"])
  hit = click(240, 0.3, 0.9, rng)
  hit[: round(0.12 * 48000)] += click(1900, 0.12, 0.6, rng)
  stem.put(ev["hit"], hit, "strike: the wrecking ball hits the row")
  for f, b, s in impacts(log[:n], "chain", 1.5):
    if f > ev["hit"] + 1:
      stem.put(f, click(1700 + 250 * b, 0.07, min(0.55, 0.1 * s), rng), f"ball {b + 1} bounces")
  stem.put(ev["spinner"], click(330, 0.18, 0.8, rng), "strike: the spinner is struck")
  stem.put(ev["tip"], click(180, 0.35, 0.85, rng), "strike: the tray tips")
  tray = np.array([f["tray"] for f in log[:n]])
  stop = ev["tip"] + int(np.argmin(tray[ev["tip"] :]))
  stem.put(stop, click(150, 0.3, 0.7, rng), "the tray hits its stop")
  flood_hits = sorted(impacts(log[:n], "flood", 1.2), key=lambda h: -h[2])[:140]
  for f, b, s in sorted(flood_hits):
    if f > ev["tip"]:
      stem.put(
        f, click(2200 + 90 * (b % 14), 0.05, min(0.32, 0.05 * s), rng), f"marble {b + 1} clicks"
      )
