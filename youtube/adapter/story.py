"""A cut of a Marble3 story: a film, or the Short cut from it, of one authored scene (docs/story.md).

A story scene is a Marble3 world whose motion is mostly written, not simulated: it says which is
which (`layout().authored`, `.physics`) and this adapter repeats that in the run's claims rather
than the physics Short's "nothing is keyframed". What it still proves is the Short's: two dry runs
log alike, and every picture filmed logs what the dry run logged at its step. The director gives
the shots for the cut the plan names; the frame, the length bounds and a score-led mix are the cut's.
"""

import json
import shutil
import subprocess
from pathlib import Path
from types import ModuleType
from typing import Any, cast

import numpy as np
from shortkit import bundle, lock
from shortkit.adapter import Profile, Run, digest
from shortkit.capture import node
from shortkit.frames import FPS, frame_count, render, sheet
from shortkit.mix import Mix
from shortkit.paths import FONT, KIT
from shortkit.qa import Bounds
from shortkit.sound import Stem

from . import (
  CAPTURE,
  HERE,
  Marble3,
  SceneError,
  build_scene,
  dry_runs,
  load_director,
  solve_camera,
)
from . import _versions as versions

# A cut's frame as the capture window [css width, css height, device scale], and what QA holds it to.
# The music is the programme here: set near the feed's level and barely ducked.
# The limiter sits half a decibel lower than a Short's: a full score through AAC overshot -1 dBTP by 0.1 (#1460).
SCORE = Mix(music_lufs=-15.0, duck=1.3, limiter="alimiter=limit=0.79:level=0:attack=1:release=50")
CUTS: dict[str, tuple[list[float], Bounds]] = {
  "film": (
    [1280, 720, 1.5],
    Bounds(120.0, 300.0, (), master="effects-only", slack_s=4.0, size=(1920, 1080)),
  ),
  "short": ([432, 768, 2.5], Bounds(20.0, 60.0, (), master="effects-only", slack_s=2.0)),
}
ENGINE = "Engine: Marble3 (npm marble3, MIT), https://marble3.dev"


def sheets(
  video: Path, folder: Path, every_s: float = 1.0, cols: int = 6, rows: int = 5, width: int = 384
) -> list[Path]:
  """Contact sheets of the whole picture, a tile every `every_s`, each stamped with its time: a film is read shot by shot."""
  folder.mkdir(parents=True, exist_ok=True)
  step = round(every_s * FPS)
  per = cols * rows
  count = -(-frame_count(video) // (step * per))
  stamp = (
    f"drawtext=fontfile={FONT}:text='%{{pts\\:hms}}':fontsize=22:fontcolor=yellow:borderw=2:x=6:y=6"
  )
  vf = f"select='not(mod(n,{step}))',scale={width}:-1,{stamp},tile={cols}x{rows}"
  out = folder / "sheet-%02d.jpg"
  subprocess.run(
    [
      "ffmpeg",
      "-v",
      "error",
      "-y",
      "-i",
      str(video),
      "-vf",
      vf,
      "-fps_mode",
      "passthrough",
      "-q:v",
      "3",
      str(out),
    ],
    check=True,
  )
  return sorted(folder.glob("sheet-*.jpg"))[:count]


class Story(Marble3):
  def __init__(self, plan: dict[str, Any]):
    cut = plan["cut"]
    if cut not in CUTS:
      raise SceneError(f"cut must be one of {', '.join(map(repr, CUTS))}, not {cut!r}")
    self.cut: str = cut
    # A second cut of the same frame from the same scene and director (docs/story.md): the director is told which.
    self.edition: str | None = plan.get("edition")
    if self.edition is not None and not (isinstance(self.edition, str) and self.edition):
      raise SceneError(f"edition must be a name, not {self.edition!r}")
    self.window, bounds = CUTS[cut]
    credits = [ENGINE, *plan.get("credits", [])]
    self.profile = Profile(name="marble3", credit_line="\n".join(credits), bounds=bounds, mix=SCORE)

  def history_key(self, run: Run) -> dict[str, Any]:
    return {"scenario": run.plan["scenario"]}

  def inputs(self, run: Run) -> dict[str, Path]:
    # The scene is the series', shared by its episodes: it is kept under a fixed name wherever the plan found it.
    return {
      "plan.json": run.plan_file,
      "scene": run.source(run.plan.get("scene", "scene")),
      "director.py": run.source(run.plan.get("director", "director.py")),
    }

  def _scene(self, run: Run) -> Path:
    return run.assets / "source" / "scene"

  def _director(self, run: Run):
    return load_director(run.assets / "source" / "director.py", f"{run.date}_{self.cut}")

  def told(self, layout: dict[str, Any]) -> dict[str, Any]:
    """What the director is given: the scene's layout, with the plan's edition when it names one."""
    return {**layout, "edition": self.edition} if self.edition else layout

  def _scene_key(self, run: Run) -> str:
    scene = self._scene(run)
    files = sorted(
      p for p in scene.rglob("*") if p.is_file() and not {"node_modules", "dist"} & set(p.parts)
    )
    capture = (CAPTURE / "capture.mjs").read_text()
    return digest([(str(p.relative_to(scene)), p.read_bytes().hex()) for p in files], capture)

  def _dry(self, run: Run) -> tuple[Path, dict[str, Any]]:
    """The scene built and dry-run twice, under Assets/scene: made again only when the scene's files change.

    A director that changes its shots, titles or sound then costs no build and no dry run.
    """
    cache, key = run.assets / "scene", self._scene_key(run)
    stamp = cache / ".inputs"
    if not (stamp.exists() and stamp.read_text() == key and (cache / "dry.json").exists()):
      shutil.rmtree(cache, ignore_errors=True)
      cache.mkdir(parents=True)
      with lock.heavy():
        dist = build_scene(self._scene(run), cache / "build", run.logs / "build.log")
        # 0 frames: the scene says how long its story is.
        dry_runs(dist, cache, 0, f"marble3-{run.plan['scenario']}", run.logs)
      stamp.write_text(key)
    return cache / "build" / "dist", json.loads((cache / "dry.json").read_text())

  def _camera(self, run: Run) -> dict[str, Any]:
    _, dry = self._dry(run)
    cam = solve_camera(
      cast(ModuleType, _Directed(self._director(run), self.told(dry["layout"]), self.cut)),
      dry["log"],
    )
    return {**cam, "size": self.window}

  def capture_key(self, run: Run) -> Any:
    # A take is the scene and the camera it is filmed through: a director's new title or sound, which
    # moves neither, films nothing again. The camera needs the dry run, so the key makes it if it must.
    return [self.cut, self._scene_key(run), digest(self._camera(run))]

  def capture(self, run: Run) -> None:
    dist, _ = self._dry(run)
    shutil.copyfile(run.assets / "scene" / "dry.json", run.take / "dry.json")
    (run.take / "camera.json").write_text(json.dumps(self._camera(run)))
    node(
      CAPTURE / "capture.mjs",
      [
        "take",
        str(dist),
        str(run.take / "camera.json"),
        str(run.take),
        f"marble3-{run.plan['scenario']}",
      ],
      run.logs / "capture.log",
      "marble3",
    )

  def edit_key(self, run: Run) -> Any:
    return [
      run.date,
      self.cut,
      self.edition,
      (run.assets / "source" / "director.py").read_text(),
      (HERE / "story.py").read_text(),
      (KIT / "shortkit" / "frames.py").read_text(),
      (KIT / "shortkit" / "cine.py").read_text(),
    ]

  def edit(self, run: Run) -> dict[str, Any]:
    d = self._director(run)
    info = json.loads((run.take / "take.json").read_text())
    cam = json.loads((run.take / "camera.json").read_text())
    dry = json.loads((run.take / "dry.json").read_text())
    n = info["frames"]
    if info["log"] != [dry["log"][k] for k in cam["scene_frame"]]:
      raise SceneError(
        "a filmed picture's log differs from the dry run's at its step: not the same scene"
      )
    if tuple(info["size"]) != self.profile.bounds.size:
      raise SceneError(f"the take is {info['size']}, the {self.cut} is {self.profile.bounds.size}")
    seconds = n / FPS
    layout = self.told(dry["layout"])
    titles = d.titles(cam, layout, self.cut)
    picture = run.edit / "picture.mp4"
    render(run.take, list(range(n)), picture, [], titles, size=self.profile.bounds.size)
    sheet(picture, run.edit / "sheet.jpg")
    sheets(picture, run.edit / "sheets")
    stem = Stem(seconds)
    d.sounds(stem, dry["log"], layout, cam, np.random.default_rng(getattr(d, "SEED", 0)))
    if getattr(d, "LOWPASS_HZ", None):
      stem.lowpass(d.LOWPASS_HZ)
    stem.write(run.edit / "game-stem.wav")
    return bundle.write(
      run.edit,
      {
        "seconds": seconds,
        "frames": n,
        "events_s": cam["events_s"],
        "take_frames": list(range(n)),
        "captions": [t.summary() for t in titles],
        "game_sounds": stem.placed,
        "cut": self.cut,
        "shots": cam["shots"],
        **({"music_edit_s": cam["music_edit_s"]} if cam.get("music_edit_s") else {}),
      },
    )

  def claims(self, run: Run) -> dict[str, Any]:
    take = json.loads((run.take / "take.json").read_text())
    layout = take["layout"]
    # A scene names a series or an episode only if it is one, and a plan an edition only if it has one.
    named = {
      "series": layout.get("series"),
      "episode": layout.get("episode"),
      "edition": self.edition,
    }
    return {
      "scenario": run.plan["scenario"],
      **{k: v for k, v in named.items() if v is not None},
      "cut": self.cut,
      "packages": versions(self._scene(run)),
      "picture": f"{take['size'][0]}x{take['size'][1]}, {take['frames']} pictures filmed one simulation step each",
      "authored": layout.get("authored"),
      "physics": layout.get("physics"),
      "bodies_simulated": max((f.get("bodies", 0) for f in take["log"]), default=0),
      "deterministic": "two dry runs bit-identical; every filmed picture's log equals the dry run's at its step",
      "keyframes": "the scene's authored parts are functions of its time, written in the scene; "
      + (
        f"the camera is the scene's own: {layout['camera'].get('through', layout['camera'].get('api'))}"
        if layout.get("camera")
        else "the camera is the director's, solved from the dry run"
      ),
      "post": "three.js post-processing passes (depth of field, bloom, grade) through Marble3's renderFrame hook",
      "counts": layout.get("counts"),
      "score": {"tempo": layout.get("tempo"), "marks_s": layout.get("marks_s")},
      "gpu": take.get("gpu"),
      "evidence": "Assets/take/dry.json, Assets/take/take.json, Assets/take/camera.json, Assets/source/ (scene and director)",
    }

  def pacing(self, info: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    shots = info.get("shots", [])
    lengths = sorted(((s["t1"] - s["t0"], s["shot"]) for s in shots), reverse=True)
    got = {
      "cut": info.get("cut"),
      "duration_s": round(info["seconds"], 2),
      "shots": len(shots),
      "longest_shots_s": [(name, round(sec, 2)) for sec, name in lengths[:3]],
      "mean_shot_s": round(info["seconds"] / max(1, len(shots)), 2),
      "closing_fade_s": round(info["seconds"] - info["events_s"]["card"], 2),
    }
    issues = []
    if lengths and lengths[0][0] > 14.0:
      issues.append(f"shot {lengths[0][1]!r} holds for {lengths[0][0]:.1f} s")
    # A take whose pictures are steps 1, 2, 1, 2 apart judders (measured on #1460's Short).
    uneven = [s["shot"] for s in shots if len(s.get("stride", [1])) > 1]
    if uneven:
      got["uneven_stride"] = uneven
      issues.append(f"uneven stride (judder) in {', '.join(uneven)}: use whole-number speeds")
    return got, issues

  def judge(self, prov: dict[str, Any]) -> str:
    c = prov["claims"]
    short = "a vertical Short cut from the film" if c.get("episode") else "a vertical Short"
    frame = "a landscape film" if c.get("cut") == "film" else short
    return (
      f"This is {frame} of a Marble3 story, scenario {c['scenario']!r}: authored animation in the engine, with "
      "Bullet simulating only what its claims list under `physics`. The stills are spread over the whole "
      "cut. Judge whether each shows a readable subject and a deliberate composition, whether the story's "
      "stages can be told apart, whether the in-world Marble3 sign can be read where it appears, and any "
      "frame that is empty, murky or burnt out."
    )

  def history_entry(self, prov: dict[str, Any]) -> dict[str, Any]:
    c = prov["claims"]
    return {
      "scenario": c["scenario"],
      **{k: c[k] for k in ("series", "episode", "edition") if c.get(k) is not None},
      "cut": c.get("cut"),
      "packages": c.get("packages"),
    }


class _Directed:
  """A story director's `camera(log, layout, cut)` behind the one-argument call `solve_camera` makes."""

  def __init__(self, d: Any, layout: dict[str, Any], cut: str):
    self.d, self.layout, self.cut = d, layout, cut

  def camera(self, log: list[dict[str, Any]]) -> dict[str, Any]:
    return self.d.camera(log, self.layout, self.cut)


def preview(plan_file: Path, out: Path, per_shot: int = 3) -> dict[str, Any]:
  """`./shorts marble3 preview`: a cut's shots as stills, before anything is filmed.

  Builds the scene, dry-runs it twice (kept in `out`, and reused while the scene is unchanged), solves
  the director's camera and takes `per_shot` stills of every shot with the scene sought to each frame.
  A sought frame has had no physics: what Bullet moves is where the dry run left it only if the scene
  has a `rest()` hook, and bodies spawned mid-story are absent. It is for framing, not for proof.
  """
  plan_file, out = plan_file.resolve(), out.resolve()
  plan = json.loads(plan_file.read_text())
  ad = Story(plan)
  scene = (plan_file.parent / plan.get("scene", "scene")).resolve()
  files = sorted(
    p for p in scene.rglob("*") if p.is_file() and not {"node_modules", "dist"} & set(p.parts)
  )
  key = digest([(str(p.relative_to(scene)), p.read_bytes().hex()) for p in files])
  stamp = out / ".scene"
  profile = f"marble3-{plan['scenario']}-preview"
  with lock.heavy():
    if not (stamp.exists() and stamp.read_text() == key and (out / "dry.json").exists()):
      shutil.rmtree(out / "build", ignore_errors=True)
      out.mkdir(parents=True, exist_ok=True)
      dist = build_scene(scene, out / "build", out / "logs" / "build.log")
      dry_runs(dist, out, 0, profile, out / "logs")
      stamp.write_text(key)
    dry = json.loads((out / "dry.json").read_text())
    d = load_director(plan_file.parent / plan.get("director", "director.py"), "preview")
    cam = solve_camera(cast(ModuleType, _Directed(d, ad.told(dry["layout"]), ad.cut)), dry["log"])
    stills = []
    for n, shot in enumerate(cam["shots"]):
      i0, i1 = round(shot["t0"] * FPS), round(shot["t1"] * FPS) - 1
      for k in range(per_shot):
        i = i0 + round((i1 - i0) * (k + 0.5) / per_shot)
        name = f"{n + 1:02d}-{shot['shot']}-{k + 1}"
        stills.append(
          {
            "name": name,
            "frame": cam["scene_frame"][i] + 1,
            # A scene that moves its own camera is sought to the frame and seen through it.
            **(
              {
                "pos": cam["pos"][i],
                "look": cam["look"][i],
                "fov": cam["fov"][i],
                "aux": {**cam["aux"][i], "fade": 1},
              }
              if "pos" in cam
              else {}
            ),
          }
        )
    site = dry["log"][-1].get("site")
    shots_file = out / f"{ad.cut}-stills.json"
    shots_file.write_text(
      json.dumps({"size": ad.window, "rest": [site[0], site[2]] if site else None, "shots": stills})
    )
    folder = out / f"{ad.cut}-stills"
    shutil.rmtree(folder, ignore_errors=True)
    node(
      CAPTURE / "stills.mjs",
      [str(out / "build" / "dist"), str(shots_file), str(folder), profile],
      out / "logs" / f"{ad.cut}-stills.log",
      "marble3",
    )
  return {
    "cut": ad.cut,
    "seconds": round(len(cam["scene_frame"]) / FPS, 2),
    "shots": len(cam["shots"]),
    "stills": str(folder),
    "events_s": cam["events_s"],
  }
