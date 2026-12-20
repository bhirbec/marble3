"""Marble3: a real Bullet simulation in a dedicated Marble3 scene, filmed one physics step per frame.

A plan names a scene (a Vite page on the published `marble3` package exposing `window.__scene`)
and its director (`director.py` beside the plan: the events, the camera, the captions and the
sounds of that one scene). The adapter builds the scene, runs it twice without pictures and refuses
a scene whose two dry runs differ, solves the camera from the dry run, films the take and refuses a
take whose log differs from the dry run. Nothing is keyframed: every position is the engine's.
"""

import importlib.util
import json
import re
import shutil
import subprocess
from pathlib import Path
from types import ModuleType
from typing import Any

import numpy as np
from PIL import Image, ImageDraw
from shortkit import bundle, lock
from shortkit.adapter import Profile, Run
from shortkit.capture import node
from shortkit.frames import FPS, EndCard, Overlay, render, sheet
from shortkit.paths import KIT
from shortkit.qa import Bounds
from shortkit.sound import Stem

HERE = Path(__file__).resolve().parent
CAPTURE = HERE.parent / "capture"
CARD_S = 2.0
# A plan's `end_card`: `marble3` is the adapter's full-screen card over the last CARD_S seconds; `none`
# leaves the whole take uncovered, for a scene that carries its own branding and loops end-to-start.
END_CARDS = ("marble3", "none")


class SceneError(RuntimeError):
  pass


def logo(size: int) -> Image.Image:
  """Marble3's pixel marble (website/public/logo.svg), drawn from its rects in the light palette."""
  svg = (HERE / "logo.svg").read_text()
  colours = {"var(--m3-l1)": "#ff3d8b", "var(--m3-l2)": "#ffffff", "var(--m3-l3)": "#a3124f"}
  im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
  d = ImageDraw.Draw(im)
  k = size / 32
  for x, y, w, h, fill in re.findall(
    r'<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="([^"]+)"/>', svg
  ):
    x0, y0 = float(x) * k, float(y) * k
    d.rectangle(
      (round(x0), round(y0), round(x0 + float(w) * k) - 1, round(y0 + float(h) * k) - 1),
      fill=colours.get(fill, fill),
    )
  return im


def end_card(start: float) -> EndCard:
  lines = [
    ("Marble3", 150, 900, (255, 255, 255)),
    ("3D game engine for the web", 66, 1080, (255, 214, 168)),
    ("Three.js + Bullet physics (WASM)", 54, 1168, (220, 210, 240)),
    ("marble3.dev", 76, 1300, (255, 61, 139)),
  ]
  return EndCard(
    start, logo(288), lines, logo_size=288, logo_y=560, veil=(22, 18, 40), veil_alpha=0.62
  )


def end_card_of(plan: dict[str, Any]) -> str:
  """The plan's `end_card`, `marble3` when absent; anything else is refused rather than guessed."""
  mode = plan.get("end_card", "marble3")
  if not isinstance(mode, str) or mode not in END_CARDS:
    raise SceneError(f"end_card must be one of {', '.join(map(repr, END_CARDS))}, not {mode!r}")
  return mode


def director(run: Run) -> ModuleType:
  return load_director(run.assets / "source" / run.plan.get("director", "director.py"), run.date)


def load_director(path: Path, tag: str) -> ModuleType:
  spec = importlib.util.spec_from_file_location(f"director_{tag}", path)
  if spec is None or spec.loader is None:
    raise SceneError(f"no director at {path}")
  module = importlib.util.module_from_spec(spec)
  spec.loader.exec_module(module)
  return module


def solve_camera(d: ModuleType, log: list[dict[str, Any]]) -> dict[str, Any]:
  """The director's camera for a dry run, with a director's `next(...)` that found no frame named.

  A bare StopIteration says nothing about which event never happened (#1449's first failure).
  """
  try:
    return d.camera(log)
  except StopIteration as e:
    raise SceneError(
      f"the director looked for an event that never happens in the {len(log) / FPS:.1f} s dry run "
      "(a `next(...)` over the log found no frame): the chain stops before it, or dry_frames is short"
    ) from e


def build_scene(scene: Path, build: Path, log: Path) -> Path:
  """Builds the scene's Vite page into `build/dist` with its locked packages; returns the dist."""
  shutil.copytree(scene, build, ignore=shutil.ignore_patterns("node_modules", "dist"))
  log.parent.mkdir(parents=True, exist_ok=True)
  with log.open("w") as f:
    for cmd in (["npm", "ci", "--no-audit", "--no-fund"], ["npx", "vite", "build"]):
      if subprocess.run(cmd, cwd=build, stdout=f, stderr=subprocess.STDOUT, check=False).returncode:
        raise SceneError(f"`{' '.join(cmd)}` failed in the scene: see {log}")
  shutil.rmtree(build / "node_modules")
  return build / "dist"


def dry_runs(dist: Path, out: Path, frames: int, profile: str, logs: Path) -> list[dict[str, Any]]:
  """Two dry runs into `out/dry.json`; refuses a scene whose runs differ. Returns the log."""
  for name in ("dry.json", "dry2.json"):
    node(
      CAPTURE / "capture.mjs",
      ["dry", str(dist), str(out / name), str(frames), profile],
      logs / f"capture-{name}.log",
      "marble3",
    )
  log = json.loads((out / "dry.json").read_text())["log"]
  if log != json.loads((out / "dry2.json").read_text())["log"]:
    raise SceneError(
      "two dry runs of the scene differ: it is not deterministic, so the take cannot be trusted"
    )
  (out / "dry2.json").unlink()
  return log


def dry(plan_file: Path, out: Path, frames: int | None = None) -> dict[str, Any]:
  """`./shorts marble3 dry`: a plan's scene built and run twice, and its director's camera solved.

  Films nothing and writes nothing under an artifact folder: it is how a scene's chain is proven
  complete and repeatable before `make` films it. `out` gets the build, the logs and dry.json.
  """
  plan_file = plan_file.resolve()
  plan = json.loads(plan_file.read_text())
  end_card_of(plan)
  out = out.resolve()
  shutil.rmtree(out / "build", ignore_errors=True)
  out.mkdir(parents=True, exist_ok=True)
  n = frames or int(plan.get("dry_frames", 900))
  with lock.heavy():
    dist = build_scene(
      plan_file.parent / plan.get("scene", "scene"), out / "build", out / "logs" / "build.log"
    )
    log = dry_runs(dist, out, n, f"marble3-{plan['scenario']}", out / "logs")
  d = load_director(plan_file.parent / plan.get("director", "director.py"), "dry")
  cam = solve_camera(d, log)
  return {
    "dry_json": str(out / "dry.json"),
    "dry_frames": n,
    "deterministic": "two dry runs bit-identical",
    "take_frames": len(cam["pos"]),
    "take_s": round(len(cam["pos"]) / FPS, 3),
    "events_s": cam["events_s"],
  }


def _versions(scene: Path) -> dict[str, str]:
  lock = json.loads((scene / "package-lock.json").read_text())["packages"]
  return {
    name: lock.get(f"node_modules/{name}", {}).get("version", "?")
    for name in ("marble3", "three", "vite")
  }


class Marble3:
  profile = Profile(
    name="marble3",
    credit_line="Engine: Marble3 (npm marble3, MIT), https://marble3.dev",
    bounds=Bounds(8.0, 30.0, ("strike",), master="effects-only"),
    lift_on="card",
  )

  def for_plan(self, plan: dict[str, Any]) -> "Marble3":
    """A plan with a `cut` is a story's film or its Short (story.py); any other is a physics Short."""
    if "cut" not in plan:
      return self
    from . import story

    return story.Story(plan)

  def stem(self, run: Run) -> str:
    return f"marble3-{run.date}-{run.plan['scenario']}"

  def history_key(self, run: Run) -> dict[str, Any]:
    return {"scenario": run.plan["scenario"]}

  def history_seed(self) -> Path | None:
    return None

  def inputs(self, run: Run) -> dict[str, Path]:
    end_card_of(run.plan)
    scene = run.plan.get("scene", "scene")
    director_file = run.plan.get("director", "director.py")
    return {
      "plan.json": run.plan_file,
      scene: run.source(scene),
      director_file: run.source(director_file),
    }

  def _scene(self, run: Run) -> Path:
    return run.assets / "source" / run.plan.get("scene", "scene")

  def capture_key(self, run: Run) -> Any:
    scene = self._scene(run)
    files = sorted(
      p for p in scene.rglob("*") if p.is_file() and not {"node_modules", "dist"} & set(p.parts)
    )
    plan = {k: run.plan.get(k) for k in ("dry_frames", "scene", "director")}
    texts = [(str(p.relative_to(scene)), p.read_bytes().hex()) for p in files]
    return [
      plan,
      texts,
      (run.assets / "source" / run.plan.get("director", "director.py")).read_text(),
    ]

  def capture(self, run: Run) -> None:
    dist = build_scene(self._scene(run), run.take / "build", run.logs / "build.log")
    frames = int(run.plan.get("dry_frames", 900))
    profile = f"marble3-{run.plan['scenario']}"
    log = dry_runs(dist, run.take, frames, profile, run.logs)
    cam = solve_camera(director(run), log)
    (run.take / "camera.json").write_text(json.dumps(cam))
    node(
      CAPTURE / "capture.mjs",
      ["take", str(dist), str(run.take / "camera.json"), str(run.take), profile],
      run.logs / "capture.log",
      "marble3",
    )

  def edit_key(self, run: Run) -> Any:
    key: list[Any] = [
      run.date,
      (HERE / "__init__.py").read_text(),
      (KIT / "shortkit" / "frames.py").read_text(),
    ]
    # Only a non-default choice joins the key, so a plan that names no card keeps the key it had.
    if (card := end_card_of(run.plan)) != "marble3":
      key.append({"end_card": card})
    return key

  def edit(self, run: Run) -> dict[str, Any]:
    d = director(run)
    info = json.loads((run.take / "take.json").read_text())
    cam = json.loads((run.take / "camera.json").read_text())
    n, log = info["frames"], info["log"]
    if log != json.loads((run.take / "dry.json").read_text())["log"][:n]:
      raise SceneError("the take's log differs from the dry run's: not the same simulation")
    seconds = n / FPS
    branded = end_card_of(run.plan) == "marble3"
    # With no card, `card` is the take's end: QA's "before the card" checks then cover every frame.
    card = seconds - CARD_S if branded else seconds
    texts = d.texts(log, cam, card)
    overlays: list[Overlay] = [end_card(card)] if branded else []
    render(run.take, list(range(n)), run.edit / "picture.mp4", texts, overlays)
    sheet(run.edit / "picture.mp4", run.edit / "sheet.jpg")
    stem = Stem(seconds, wrap=not branded)
    d.sounds(stem, log, cam, np.random.default_rng(getattr(d, "SEED", 0)))
    if getattr(d, "LOWPASS_HZ", None):
      stem.lowpass(d.LOWPASS_HZ)
    stem.write(run.edit / "game-stem.wav")
    return bundle.write(
      run.edit,
      {
        "seconds": seconds,
        "frames": n,
        "events_s": {**cam["events_s"], "card": card},
        "take_frames": list(range(n)),
        "captions": [t.summary() for t in texts],
        "game_sounds": stem.placed,
      },
    )

  def claims(self, run: Run) -> dict[str, Any]:
    take = json.loads((run.take / "take.json").read_text())
    return {
      "scenario": run.plan["scenario"],
      "packages": _versions(self._scene(run)),
      "physics": run.plan.get("physics", "Bullet through Marble3"),
      "deterministic": "two dry runs bit-identical; the filmed take's log equals the dry run's",
      "frames": take["frames"],
      "gpu": take.get("gpu"),
      "keyframes": "none: every body position is the engine's; the camera is solved from the dry run",
      "evidence": "Assets/take/dry.json, Assets/take/take.json, Assets/source/ (scene and director)",
    }

  def pacing(self, info: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    events = info["events_s"]
    got = {
      "events_s": {k: round(v, 2) for k, v in events.items()},
      "end_card_s": round(info["seconds"] - events["card"], 2),
      "duration_s": round(info["seconds"], 2),
    }
    first = min((v for k, v in events.items() if k != "card"), default=0.0)
    issues = []
    if first > 1.0:
      issues.append("Nothing happens in the first second")
    if got["end_card_s"] > 2.1:
      issues.append("End card exceeds 2 seconds")
    return got, issues

  def judge(self, prov: dict[str, Any]) -> str:
    edit = prov.get("edit", {})
    card = edit.get("events_s", {}).get("card")
    looped = card is not None and edit.get("seconds", 0) - card < 1 / FPS
    close = (
      "the scene's own branding (there is no adapter end card: the Short loops end-to-start)"
      if looped
      else "the end card"
    )
    return (
      f"This is a Marble3 game-engine physics Short, scenario {prov['claims']['scenario']!r}: every "
      "motion is a real Bullet simulation. Judge the hook in the first second, whether the moving "
      f"subject is readable, slack stretches (see longest_low_motion), the payoff and {close}."
    )

  def history_entry(self, prov: dict[str, Any]) -> dict[str, Any]:
    return {"scenario": prov["claims"]["scenario"], "packages": prov["claims"].get("packages")}


ADAPTER = Marble3()


def register_cli(sub: Any) -> None:
  m3 = sub.add_parser(
    "marble3", help="Marble3: prove a scene's chain, or frame a story's shots, before filming"
  )
  commands = m3.add_subparsers(dest="action", required=True)
  dry_command = commands.add_parser(
    "dry", help="build the plan's scene, run it twice without pictures and solve its camera"
  )
  dry_command.add_argument("plan", type=Path)
  dry_command.add_argument("--out", type=Path, required=True)
  dry_command.add_argument("--frames", type=int)
  preview_command = commands.add_parser("preview", help="frame a story's shots as stills")
  preview_command.add_argument("plan", type=Path)
  preview_command.add_argument("--out", type=Path, required=True)
  preview_command.add_argument("--per-shot", type=int, default=3)


def run_cli(args: Any) -> dict[str, Any]:
  if args.action == "preview":
    from . import story

    return story.preview(args.plan, args.out, args.per_shot)
  return dry(args.plan, args.out, args.frames)
