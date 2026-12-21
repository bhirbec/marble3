"""A Marble3 story cut: the plan picks the adapter, the frame and the mix; the claims are the scene's own."""

import json
from pathlib import Path

import pytest
import shortkit.products.marble3 as m3
from PIL import Image
from shortkit import delivery, frames, mix
from shortkit.products import Run, adapter
from shortkit.products.marble3 import story
from shortkit.qa import Bounds

LAYOUT = {
  "series": "SEED",
  "episode": 1,
  "seconds": 2.0,
  "tempo": {"bpm": 120, "offset_s": 0.0, "beats_per_bar": 4},
  "marks_s": {"land": 0.5},
  "authored": ["the unfolding"],
  "physics": ["the landing"],
  "counts": {"robot_voxels": 8},
}
DIRECTOR = """
from shortkit.cine import Title

def camera(log, layout, cut):
  n = 60 if cut == "short" else 120
  steps = list(range(0, 120, 2)) if cut == "short" else list(range(120))
  return {"pos": [[0, 0, 0]] * n, "look": [[0, 0, 1]] * n, "fov": [40] * n, "aux": [{}] * n, "scene_frame": steps,
          "shots": [{"shot": "only", "t0": 0.0, "t1": n / 60}], "events_s": {"land": 0.25, "card": n / 60 - 0.5}}

def titles(cam, layout, cut):
  return [Title("SEED", 0.0, 0.5, 0.1, 0.1, 0.1)]

def sounds(stem, log, layout, cam, rng):
  pass
"""


def _plan(tmp_path: Path, **extra) -> Path:
  (tmp_path / "world" / "scene" / "src").mkdir(parents=True)
  (tmp_path / "world" / "scene" / "src" / "main.ts").write_text("// a scene")
  ep = tmp_path / "world" / "ep1"
  ep.mkdir()
  (ep / "director.py").write_text(DIRECTOR)
  plan = {
    "product": "marble3",
    "scenario": "seed-ep1",
    "scene": "../scene",
    "director": "director.py",
    "date": "2026-12-19",
    **extra,
  }
  (ep / "plan.json").write_text(json.dumps(plan))
  return ep / "plan.json"


def test_a_plan_with_a_cut_is_a_story_and_any_other_is_the_physics_short(tmp_path):
  film = adapter("marble3", {"cut": "film", "credits": ["Sky: ESO/S. Brunier"]})
  assert isinstance(film, story.Story) and film.profile.name == "marble3"
  assert film.profile.bounds.size == (1920, 1080) and film.profile.bounds.longest >= 240
  assert film.profile.mix.music_lufs == -15 and film.profile.mix.duck < 2
  assert film.profile.credit_line.splitlines() == [story.ENGINE, "Sky: ESO/S. Brunier"]
  short = adapter("marble3", {"cut": "short"})
  assert short.profile.bounds.size == (1080, 1920) and short.profile.bounds.longest == 60
  assert (
    adapter("marble3", {"scenario": "chain"}) is m3.ADAPTER and adapter("marble3") is m3.ADAPTER
  )
  with pytest.raises(m3.SceneError, match="cut must be one of"):
    adapter("marble3", {"cut": "trailer"})


def test_the_series_scene_is_kept_under_one_name_wherever_the_plan_found_it(tmp_path):
  run = Run("marble3", _plan(tmp_path, cut="film"), tmp_path / "art")
  inputs = adapter("marble3", run.plan).inputs(run)
  assert set(inputs) == {"plan.json", "scene", "director.py"}
  assert inputs["scene"] == (tmp_path / "world" / "scene").resolve()


def _take(
  tmp_path: Path,
  cut: str,
  monkeypatch,
  log=None,
  size=None,
  director=DIRECTOR,
  layout=LAYOUT,
  **plan,
) -> tuple[Run, story.Story, list]:
  run = Run("marble3", _plan(tmp_path, cut=cut, **plan), tmp_path / "art")
  ad = adapter("marble3", run.plan)
  assert isinstance(ad, story.Story)
  src = run.assets / "source"
  src.mkdir(parents=True)
  (src / "director.py").write_text(director)
  (src / "scene").mkdir()
  (src / "scene" / "package-lock.json").write_text(
    json.dumps({"packages": {"node_modules/marble3": {"version": "0.5.0"}}})
  )
  run.take.mkdir(parents=True)
  run.edit.mkdir(parents=True)
  dry = [{"t": i, "bodies": i // 100} for i in range(120)]
  d = story.load_director(src / "director.py", "t")
  cam = d.camera(dry, layout, cut)
  filmed = [dry[k] for k in cam["scene_frame"]] if log is None else log
  (run.take / "dry.json").write_text(json.dumps({"layout": layout, "log": dry}))
  (run.take / "camera.json").write_text(json.dumps(cam))
  (run.take / "take.json").write_text(
    json.dumps(
      {
        "layout": layout,
        "frames": len(cam["scene_frame"]),
        "log": filmed,
        "size": size or list(ad.profile.bounds.size),
        "gpu": "test",
      }
    )
  )
  calls: list = []

  def render(take, picked, out, texts, overlays, size):
    calls.append((picked, overlays, size))
    out.write_bytes(b"")

  monkeypatch.setattr(story, "render", render)
  monkeypatch.setattr(story, "sheet", lambda *a: None)
  monkeypatch.setattr(story, "sheets", lambda *a: [])
  return run, ad, calls


def test_the_film_is_edited_in_its_own_frame_with_no_end_card(tmp_path, monkeypatch):
  run, ad, calls = _take(tmp_path, "film", monkeypatch)
  info = ad.edit(run)
  picked, overlays, size = calls[0]
  assert size == (1920, 1080) and picked == list(range(120)) and len(overlays) == 1
  assert (
    info["cut"] == "film"
    and info["events_s"] == {"land": 0.25, "card": 1.5}
    and info["shots"][0]["shot"] == "only"
  )
  assert info["captions"] == [{"text": "SEED", "t0": 0.0, "t1": 0.5}]


def test_the_short_films_every_other_step_and_is_checked_against_those_steps(tmp_path, monkeypatch):
  run, ad, calls = _take(tmp_path, "short", monkeypatch)
  assert ad.edit(run)["frames"] == 60 and calls[0][2] == (1080, 1920)


def test_a_take_that_is_not_the_dry_run_or_not_the_cuts_frame_is_refused(tmp_path, monkeypatch):
  run, ad, _ = _take(
    tmp_path / "a", "short", monkeypatch, log=[{"t": i, "bodies": 0} for i in range(60)]
  )
  with pytest.raises(m3.SceneError, match="differs from the dry run's at its step"):
    ad.edit(run)
  run, ad, _ = _take(tmp_path / "b", "film", monkeypatch, size=[1080, 1920])
  with pytest.raises(m3.SceneError, match="the film is"):
    ad.edit(run)


def test_a_story_claims_what_its_scene_says_is_authored_and_what_is_bullets(tmp_path, monkeypatch):
  run, ad, _ = _take(tmp_path, "film", monkeypatch)
  claims = ad.claims(run)
  assert claims["authored"] == ["the unfolding"] and claims["physics"] == ["the landing"]
  assert claims["bodies_simulated"] == 1 and claims["cut"] == "film" and claims["series"] == "SEED"
  assert "none" not in claims["keyframes"] and claims["packages"]["marble3"] == "0.5.0"
  pacing, issues = ad.pacing(
    {
      "cut": "film",
      "seconds": 200.0,
      "events_s": {"card": 197.0},
      "shots": [{"shot": "a", "t0": 0, "t1": 16}, {"shot": "b", "t0": 16, "t1": 200}],
    }
  )
  assert pacing["closing_fade_s"] == 3.0 and issues == ["shot 'b' holds for 184.0 s"]
  assert "authored animation" in ad.judge({"claims": claims})


def test_a_plan_names_an_edition_of_its_cut_and_the_director_is_told_which(tmp_path, monkeypatch):
  director = DIRECTOR.replace('Title("SEED"', 'Title(layout.get("edition", "first")')
  run, ad, _ = _take(tmp_path / "a", "film", monkeypatch, director=director, edition="v2")
  assert ad.told(LAYOUT)["edition"] == "v2" and ad.edit(run)["captions"][0]["text"] == "v2"
  assert ad.claims(run)["edition"] == "v2"
  assert ad.history_entry({"claims": ad.claims(run)})["edition"] == "v2"
  run, ad, _ = _take(tmp_path / "b", "film", monkeypatch, director=director)
  assert ad.told(LAYOUT) is LAYOUT and ad.edit(run)["captions"][0]["text"] == "first"
  assert "edition" not in ad.claims(run)
  with pytest.raises(m3.SceneError, match="edition must be a name"):
    adapter("marble3", {"cut": "film", "edition": ""})


SCENE_CAMERA = {
  "api": "marble3/camera",
  "through": "a CameraTimeline sought by a CameraRig",
  "shots": [{"name": "in", "start": 0, "end": 1.25}, {"name": "round", "start": 1.25, "end": 2.0}],
}
SCENE_DIRECTOR = """
from shortkit.cine import scene_camera

def camera(log, layout, cut):
  return {**scene_camera(layout), "events_s": {"card": layout["seconds"] - 0.5}}

def titles(cam, layout, cut):
  return []

def sounds(stem, log, layout, cam, rng):
  pass
"""


def test_a_scene_that_moves_its_own_camera_is_filmed_step_for_step_and_says_so(
  tmp_path, monkeypatch
):
  layout = {k: v for k, v in LAYOUT.items() if k != "episode"} | {"camera": SCENE_CAMERA}
  run, ad, calls = _take(tmp_path, "short", monkeypatch, director=SCENE_DIRECTOR, layout=layout)
  cam = json.loads((run.take / "camera.json").read_text())
  assert "pos" not in cam and cam["scene_frame"] == list(range(120))
  info = ad.edit(run)
  assert info["frames"] == 120 and calls[0][0] == list(range(120))
  assert [s["shot"] for s in info["shots"]] == ["in", "round"] and info["events_s"] == {"card": 1.5}
  claims = ad.claims(run)
  assert (
    "the camera is the scene's own: a CameraTimeline sought by a CameraRig" in claims["keyframes"]
  )
  judged = ad.judge({"claims": claims})
  assert "a vertical Short of a Marble3 story" in judged and "cut from the film" not in judged


def test_a_frame_of_another_size_is_rendered_as_it_was_filmed(tmp_path):
  (tmp_path / "frames").mkdir()
  Image.new("RGB", (64, 36), (10, 20, 30)).save(tmp_path / "frames" / "00000.jpg")
  frames._init(
    {
      "dir": str(tmp_path),
      "frames": [0],
      "boxes": [None],
      "texts": [],
      "overlays": [],
      "size": (64, 36),
    }
  )
  assert len(frames._frame(0)) == 64 * 36 * 3
  frames._init(
    {
      "dir": str(tmp_path),
      "frames": [0],
      "boxes": [None],
      "texts": [],
      "overlays": [],
      "size": (32, 18),
    }
  )
  assert len(frames._frame(0)) == 32 * 18 * 3


def test_a_score_led_mix_barely_ducks_and_fades_out_like_a_film(tmp_path, monkeypatch):
  calls: list = []
  monkeypatch.setattr(mix, "ffmpeg", lambda *a: calls.append(a) or "")
  monkeypatch.setattr(mix, "loudness", lambda *a, **k: {"I": -20.0, "LRA": 1.0, "TP": -3.0})
  policy = mix.Mix(music_lufs=-15.0, duck=1.3, fades="film")
  mix.variant(
    tmp_path,
    tmp_path / "fx.wav",
    tmp_path / "m.mp3",
    0.0,
    tmp_path / "out.mp4",
    200.0,
    policy,
    -15.0,
  )
  graph = next(
    a[a.index("-filter_complex") + 1]
    for a in calls
    if "-filter_complex" in a and "sidechaincompress" in a[a.index("-filter_complex") + 1]
  )
  assert "ratio=1.3" in graph and "afade=t=out:st=197.000:d=3" in graph
  with pytest.raises(mix.MixError, match="duck"):
    mix.Mix(duck=0.5)
  assert mix.Mix().duck == 4.0 and Bounds().size == (1080, 1920)


def test_a_film_and_its_short_are_delivered_together_from_their_own_folders(tmp_path):
  art = tmp_path / "art"
  for label in ("film", "short"):
    run = art / "Assets" / label
    (run / "Assets" / "variants").mkdir(parents=True)
    (run / "Assets" / "variants" / "v.mp4").write_bytes(label.encode())
    delivery.deliver(
      run,
      [
        {
          "file": f"01-main-marble3-2026-12-19-seed-ep1-{label}-score.mp4",
          "source": "Assets/variants/v.mp4",
          "label": "score",
        }
      ],
    )
  done = delivery.collect(art, {"film": art / "Assets" / "film", "short": art / "Assets" / "short"})
  names = [d["file"] for d in done["delivered"]]
  assert names == [
    "01-film-marble3-2026-12-19-seed-ep1-film-score.mp4",
    "02-short-marble3-2026-12-19-seed-ep1-short-score.mp4",
  ]
  assert sorted(p.name for p in art.iterdir()) == [*names, "Assets"] and delivery.verify(art) == []
  (art / "Assets" / "film" / names[0].replace("01-film", "01-main")).write_bytes(b"changed")
  with pytest.raises(delivery.DeliveryError, match="no verified delivery"):
    delivery.collect(art, {"film": art / "Assets" / "film"})
  with pytest.raises(delivery.DeliveryError, match="is not under"):
    delivery.collect(art, {"film": tmp_path})


def test_the_encoder_is_fed_every_frame_in_order_a_batch_at_a_time(tmp_path, monkeypatch):
  (tmp_path / "frames").mkdir()
  for i in range(20):
    Image.new("RGB", (8, 8), (i * 10, 0, 0)).save(tmp_path / "frames" / f"{i:05d}.png")
    (tmp_path / "frames" / f"{i:05d}.png").rename(tmp_path / "frames" / f"{i:05d}.jpg")
  written: list[bytes] = []

  class Encoder:
    stdin = type(
      "Pipe", (), {"write": lambda self, raw: written.append(raw), "close": lambda self: None}
    )()

    def wait(self) -> int:
      return 0

  monkeypatch.setattr(frames.subprocess, "Popen", lambda *a, **k: Encoder())
  frames.render(tmp_path, list(range(20)), tmp_path / "out.mp4", workers=1, size=(8, 8))
  assert [raw[0] for raw in written] == [i * 10 for i in range(20)] and all(
    len(raw) == 8 * 8 * 3 for raw in written
  )


def test_a_new_title_or_sound_keeps_the_take_and_a_new_camera_films_again(tmp_path, monkeypatch):
  run = Run("marble3", _plan(tmp_path, cut="film"), tmp_path / "art")
  ad = adapter("marble3", run.plan)
  assert isinstance(ad, story.Story)
  src = run.assets / "source"
  (src / "scene").mkdir(parents=True)
  (src / "scene" / "main.ts").write_text("// a scene")
  (src / "director.py").write_text(DIRECTOR)
  built: list[str] = []

  def build_scene(scene, build, log):
    built.append(str(scene))
    return build / "dist"

  def dry_runs(dist, out, frames, profile, logs):
    (out / "dry.json").write_text(
      json.dumps({"layout": LAYOUT, "log": [{"t": i} for i in range(120)]})
    )
    return []

  monkeypatch.setenv("SHORTS_LOCK", str(tmp_path / "lock"))
  monkeypatch.setattr(story, "build_scene", build_scene)
  monkeypatch.setattr(story, "dry_runs", dry_runs)
  first, cut = ad.capture_key(run), ad.edit_key(run)
  assert len(built) == 1 and (run.assets / "scene" / "dry.json").exists()
  (src / "director.py").write_text(DIRECTOR.replace('Title("SEED"', 'Title("SEED, AGAIN"'))
  assert ad.capture_key(run) == first and ad.edit_key(run) != cut and len(built) == 1
  (src / "director.py").write_text(DIRECTOR.replace("[40] * n", "[35] * n"))
  assert (
    ad.capture_key(run) != first and len(built) == 1
  )  # another camera: a new take, the same dry run
  (src / "scene" / "main.ts").write_text("// another scene")
  assert ad.capture_key(run) != first and len(built) == 2


def test_the_pursuit_short_keeps_the_films_speed_and_its_score_under_each_take():
  from types import SimpleNamespace

  from shortkit.cine import Tempo

  pursuit = Path(__file__).resolve().parents[1] / "examples/marble3story/pursuit/director.py"
  d = m3.load_director(pursuit, "pursuit_test")
  cut = d.short_cut(SimpleNamespace(bar=Tempo(127, -0.0203).bar))
  assert all(take.speed == 1 for take in cut)
  edit = d.music_edit(cut)
  # Contiguous takes share one stretch of the score; every stretch is a take's own time.
  assert len(edit) < len(cut) and edit[0][0] == round(cut[0].start, 4)
  assert abs(sum(b - a for a, b in edit) - sum(t.end - t.start for t in cut)) < 1e-3
