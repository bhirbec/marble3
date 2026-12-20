"""A Short that loops end-to-start: no adapter end card (Marble3) and no music fades at the seam.

Both are plan opt-ins; a plan that names neither must render exactly as it did before.
"""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest
import shortkit.products.marble3 as m3
from shortkit import bundle, mix, qa
from shortkit.frames import FPS, EndCard
from shortkit.products import Run
from shortkit.sound import RATE, Stem


def test_the_standard_fades_are_the_filter_the_mix_always_used():
  for total in (8.0, 12.35, 29.9833):
    old = f"afade=t=in:d=0.3,afade=t=out:st={total - 0.8:.3f}:d=0.8"
    assert mix.fade_filter(total) == old
    assert mix.fade_filter(total, "standard") == old


def test_loop_fades_keep_only_a_de_click_ramp_at_each_end():
  assert mix.fade_filter(10.0, "loop") == "afade=t=in:d=0.02,afade=t=out:st=9.980:d=0.02"


@pytest.mark.parametrize("plan", [{}, {"music_fades": "standard"}])
def test_a_plan_without_loop_fades_gets_the_standard_ones(plan):
  assert mix.fades_of(plan) == "standard"


@pytest.mark.parametrize("value", ["Loop", "none", "", True, None, 0, ["loop"]])
def test_an_unknown_music_fades_value_is_refused(value):
  with pytest.raises(mix.MixError, match="music_fades must be one of"):
    mix.fades_of({"music_fades": value})


def _variant(tmp_path, monkeypatch, fades="standard") -> tuple[list[str], dict]:
  """Runs mix.variant with ffmpeg stood in for: returns the music bed's filter graph and the report."""
  calls: list[tuple[str, ...]] = []
  monkeypatch.setattr(mix, "ffmpeg", lambda *a: calls.append(a) or "")
  monkeypatch.setattr(mix, "loudness", lambda *a, **k: {"I": -20.0, "LRA": 1.0, "TP": -3.0})
  out = tmp_path / "v.mp4"
  report = mix.variant(
    tmp_path, tmp_path / "fx.wav", tmp_path / "m.mp3", 1.5, out, 10.0, mix.Mix(fades=fades)
  )
  graphs = [a[a.index("-filter_complex") + 1] for a in calls if "-filter_complex" in a]
  return graphs, report


def test_the_mix_uses_the_standard_fades_unless_the_plan_loops(tmp_path, monkeypatch):
  graphs, report = _variant(tmp_path, monkeypatch)
  assert mix.fade_filter(10.0) in graphs[0] and "music_fades" not in report
  graphs, report = _variant(tmp_path, monkeypatch, fades="loop")
  assert mix.fade_filter(10.0, "loop") in graphs[0] and "d=0.8" not in graphs[0]
  assert report["music_fades"] == "loop"
  assert json.loads((tmp_path / "v.mix.json").read_text())["music_fades"] == "loop"


def test_the_mix_refuses_an_unknown_fade_mode(tmp_path, monkeypatch):
  with pytest.raises(mix.MixError, match="unknown music fades"):
    mix.Mix(fades="fast")
  assert mix.Mix() == mix.Mix(fades="standard")


def _bundle(tmp_path, card):
  for f in bundle.FILES[:2]:
    (tmp_path / f).write_bytes(b"")
  info = {
    "seconds": 2.0,
    "frames": 120,
    "events_s": {"go": 0.2, "card": card},
    "take_frames": list(range(120)),
    "captions": [],
    "game_sounds": [],
  }
  (tmp_path / "edit.json").write_text(json.dumps(info))
  return tmp_path


def test_a_card_at_the_end_of_the_cut_is_no_card_and_validates(tmp_path):
  assert bundle.validate(_bundle(tmp_path, 2.0))["events_s"]["card"] == 2.0
  with pytest.raises(bundle.BundleError, match="inside the cut"):
    bundle.validate(_bundle(tmp_path, 2.01))


DIRECTOR = """
def camera(log):
  return {"events_s": {"go": 0.1}}

def texts(log, cam, card):
  return []

def sounds(stem, log, cam, rng):
  pass
"""


def _run(tmp_path, **plan) -> Run:
  tmp_path.mkdir(parents=True, exist_ok=True)
  plan_file = tmp_path / "plan.json"
  plan_file.write_text(
    json.dumps({"product": "marble3", "date": "2026-12-19", "scenario": "loop", **plan})
  )
  run = Run("marble3", plan_file, tmp_path / "art")
  (run.assets / "source").mkdir(parents=True)
  (run.assets / "source" / "director.py").write_text(DIRECTOR)
  return run


@pytest.mark.parametrize("value", ["Marble3", "off", False, None, ""])
def test_marble3_refuses_an_unknown_end_card_before_filming(tmp_path, value):
  run = _run(tmp_path, end_card=value)
  with pytest.raises(m3.SceneError, match="end_card must be one of"):
    m3.ADAPTER.edit_key(run)


def test_marble3_s_edit_key_is_unchanged_by_default_and_changed_by_no_card(tmp_path):
  absent = m3.ADAPTER.edit_key(_run(tmp_path / "a"))
  named = m3.ADAPTER.edit_key(_run(tmp_path / "b", end_card="marble3"))
  none = m3.ADAPTER.edit_key(_run(tmp_path / "c", end_card="none"))
  assert absent == named
  assert len(absent) == 3  # the key a plan without the field had: date, adapter, frames
  assert none[:3] == absent and none[3:] == [{"end_card": "none"}]


def _edit(tmp_path, monkeypatch, **plan) -> tuple[dict, list]:
  run = _run(tmp_path, **plan)
  n = 600
  log = [{"t": i} for i in range(n)]
  run.take.mkdir(parents=True)
  run.edit.mkdir(parents=True)
  (run.take / "take.json").write_text(json.dumps({"frames": n, "log": log}))
  (run.take / "dry.json").write_text(json.dumps({"log": log}))
  (run.take / "camera.json").write_text(json.dumps({"events_s": {"go": 0.1}}))
  overlays: list = []

  def render(_take, _frames, out: Path, _texts, ovs):
    overlays.extend(ovs)
    out.write_bytes(b"")

  monkeypatch.setattr(m3, "render", render)
  monkeypatch.setattr(m3, "sheet", lambda *a: None)
  return m3.ADAPTER.edit(run), overlays


def test_by_default_the_take_closes_on_the_two_second_end_card(tmp_path, monkeypatch):
  info, overlays = _edit(tmp_path, monkeypatch)
  assert info["events_s"]["card"] == pytest.approx(10.0 - m3.CARD_S)
  assert len(overlays) == 1 and isinstance(overlays[0], EndCard)
  assert overlays[0].start == pytest.approx(8.0)
  got, issues = m3.ADAPTER.pacing(info)
  assert got["end_card_s"] == 2.0 and not issues


def test_a_loop_plan_shows_the_whole_take_and_marks_the_card_at_its_end(tmp_path, monkeypatch):
  info, overlays = _edit(tmp_path, monkeypatch, end_card="none")
  assert overlays == []
  assert info["events_s"]["card"] == info["seconds"] == 600 / FPS
  got, issues = m3.ADAPTER.pacing(info)
  assert got["end_card_s"] == 0.0 and not issues
  prov = {"claims": {"scenario": "loop"}, "edit": info}
  assert "no adapter end card" in m3.ADAPTER.judge(prov)
  default, _ = _edit(tmp_path / "d", monkeypatch)
  assert "the end card." in m3.ADAPTER.judge({"claims": {"scenario": "x"}, "edit": default})


def _clip(path: Path, video: str, audio: str, seconds: float = 1.0) -> Path:
  """A clip at 60 fps, made by ffmpeg's own sources: no capture, no network."""
  args = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", video, "-f", "lavfi", "-i", audio]
  enc = ["-t", f"{seconds:g}", "-r", "60", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]
  subprocess.run([*args, *enc, str(path)], check=True)
  return path


ffmpeg_only = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")


@ffmpeg_only
def test_a_still_loop_has_no_seam_and_plays_three_times(tmp_path):
  mp4 = _clip(tmp_path / "loop.mp4", "color=c=0x3366cc:s=270x480:r=60", "sine=f=220:r=48000")
  changes = qa.picture_changes(mp4)
  joint = qa.seam(mp4, changes)
  assert joint["picture_jump"] < 0.5 and abs(joint["sound_step_db"]) < 1.0
  assert joint["sound_dip_db"] > -3.0
  assert qa.loop_decode(mp4) == {"plays": 3, "errors": "none", "frames": 180}


@ffmpeg_only
def test_a_cut_that_ends_elsewhere_shows_its_seam(tmp_path):
  # A wipe from black to white and a tone swelling from silence: the end meets nothing like the start.
  video = "color=c=black:s=270x480:r=60,geq=lum='255*lt(X,W*T)':cb=128:cr=128"
  audio = "aevalsrc=sin(440*2*PI*t)*t*t:s=48000"
  mp4 = _clip(tmp_path / "cut.mp4", video, audio)
  joint = qa.seam(mp4, qa.picture_changes(mp4))
  assert joint["picture_jump"] > joint["picture_change_p95"]
  assert joint["sound_step_db"] < -6.0 and joint["sound_dip_db"] < -6.0


@pytest.mark.parametrize(("plan", "peak"), [({}, -1.5), ({"effects_peak_db": -9}, -9.0)])
def test_a_plan_may_lower_the_effects_peak(plan, peak):
  assert mix.effects_peak_of(plan) == peak


@pytest.mark.parametrize("value", [0, -1.0, -30, "quiet", True, None])
def test_a_louder_silent_or_unreadable_effects_peak_is_refused(value):
  with pytest.raises(mix.MixError, match="effects_peak_db must be"):
    mix.effects_peak_of({"effects_peak_db": value})


def test_the_effects_stem_is_levelled_to_the_plans_peak(tmp_path, monkeypatch):
  calls: list[tuple[str, ...]] = []
  monkeypatch.setattr(mix, "ffmpeg", lambda *a: calls.append(a) or "")
  monkeypatch.setattr(mix, "loudness", lambda *a, **k: {"I": -30.0, "LRA": 1.0, "TP": -4.0})
  assert mix.effects(tmp_path, tmp_path / "fx.wav", 10.0, mix.Mix()) == 2.5
  assert mix.effects(tmp_path, tmp_path / "fx.wav", 10.0, mix.Mix(), -9.0) == -5.0
  assert "volume=-5.00dB" in calls[-1][calls[-1].index("-af") + 1]


def test_wrap_fades_crossfade_the_end_into_the_music_before_the_start(tmp_path, monkeypatch):
  assert mix.fades_of({"music_fades": "wrap"}) == "wrap"
  graphs, report = _variant(tmp_path, monkeypatch, fades="wrap")
  bed = graphs[0]
  assert "afade=t=in" not in bed.split("[p0]")[0]  # the excerpt itself starts at full level
  assert "atrim=1.0000:1.5000" in bed and f"adelay={round(9.5 * 48000)}S" in bed
  assert report["music_fades"] == "wrap"


def test_wrap_fades_need_music_before_the_start(tmp_path, monkeypatch):
  monkeypatch.setattr(mix, "loudness", lambda *a, **k: {"I": -20.0, "LRA": 1.0, "TP": -3.0})
  with pytest.raises(mix.MixError, match="at least 0.5 s"):
    mix.variant(
      tmp_path,
      tmp_path / "fx.wav",
      tmp_path / "m.wav",
      0.2,
      tmp_path / "v.mp4",
      4.0,
      mix.Mix(fades="wrap"),
    )


@ffmpeg_only
@pytest.mark.parametrize(("fades", "smooth"), [("wrap", True), ("loop", False)])
def test_a_wrapped_bed_has_no_dip_at_the_seam(tmp_path, fades, smooth):
  # A 220 Hz tone stands in for a track at a whole-bar loop: 2 s is 440 cycles, so the end lines up.
  edit = tmp_path / "edit"
  edit.mkdir()
  run = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi"]
  subprocess.run(
    [
      *run,
      "-i",
      "color=c=gray:s=64x64:r=60",
      "-t",
      "2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      str(edit / "picture.mp4"),
    ],
    check=True,
  )
  subprocess.run(
    [*run, "-i", "anullsrc=r=48000:cl=stereo", "-t", "2", str(tmp_path / "fx.wav")], check=True
  )
  subprocess.run([*run, "-i", "sine=f=220:r=48000", "-t", "6", str(tmp_path / "m.wav")], check=True)
  out = tmp_path / "v.mp4"
  mix.variant(edit, tmp_path / "fx.wav", tmp_path / "m.wav", 1.0, out, 2.0, mix.Mix(fades=fades))
  pcm = subprocess.run(
    [
      "ffmpeg",
      "-v",
      "error",
      "-i",
      str(out.with_suffix(".music-stem.wav")),
      "-f",
      "f32le",
      "-ac",
      "2",
      "-",
    ],
    capture_output=True,
    check=True,
  ).stdout
  dip = qa.sound_dip(np.frombuffer(pcm, np.float32).reshape(-1, 2), 48000)
  assert (dip > -1.0) if smooth else (dip < -6.0)


def test_a_looping_stem_carries_a_sound_s_tail_past_the_end_to_its_start():
  clip = np.ones((RATE // 2, 2), np.float32)
  plain, looped = Stem(1.0), Stem(1.0, wrap=True)
  for stem in (plain, looped):
    stem.put(45, clip, "strike: late")  # 0.75 s: a quarter second over the end
  assert plain.y[: RATE // 4].sum() == 0 and plain.y[-1, 0] == 1
  assert looped.y[: RATE // 4, 0].min() == 1 and looped.y[RATE // 4 :, 0].sum() == RATE // 4
  assert np.array_equal(plain.y[RATE // 2 :], looped.y[RATE // 2 :])


@ffmpeg_only
@pytest.mark.parametrize(("step", "seam_like_its_frames"), [(4, True), (240 / 59, False)])
def test_a_seam_that_holds_a_frame_in_motion_is_told_from_a_seamless_one(
  tmp_path, step, seam_like_its_frames
):
  # A bar sliding across a 240 px frame: at 4 px a frame its 60th frame would be its first again,
  # so the seam is one more step; at 240/59 the last frame already is the first, a held frame.
  video = f"color=c=black:s=240x480:r=60,geq=lum='255*lt(mod(X-{step}*N\\,240)\\,60)':cb=128:cr=128"
  mp4 = _clip(tmp_path / "bar.mp4", video, "sine=f=220:r=48000")
  ratio = qa.seam(mp4, qa.picture_changes(mp4))["picture_jump_vs_near"]
  assert (0.5 <= ratio <= 2.0) is seam_like_its_frames


@ffmpeg_only
def test_the_aac_padding_past_the_last_frame_is_not_read_as_a_gap(tmp_path):
  # 1.5 s is 70.3 AAC frames: ffmpeg decodes 15 ms of encoder padding that the edit list trims.
  mp4 = _clip(tmp_path / "pad.mp4", "color=c=gray:s=64x64:r=60", "sine=f=200:r=48000", 1.5)
  assert qa.seam(mp4, qa.picture_changes(mp4))["sound_dip_db"] > -3.0
