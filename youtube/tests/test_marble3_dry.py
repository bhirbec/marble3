"""`./shorts marble3 dry`: a scene's chain proven complete and repeatable before anything is filmed."""

import json
from pathlib import Path

import pytest
import shortkit.products.marble3 as m3
from shortkit import cli

ROOT = Path(__file__).resolve().parents[1]

DIRECTOR = """
def camera(log):
  hit = next(i for i, f in enumerate(log) if f["x"] > 1)
  return {"pos": [[0, 0, 0]] * (hit + 2), "look": [], "fov": [], "events_s": {"hit": hit / 60}}
"""


def _plan(tmp_path: Path, director: str = DIRECTOR) -> Path:
  (tmp_path / "scene").mkdir()
  (tmp_path / "director.py").write_text(director)
  plan = {"product": "marble3", "scenario": "s", "dry_frames": 30}
  (tmp_path / "plan.json").write_text(json.dumps(plan))
  return tmp_path / "plan.json"


@pytest.fixture
def scene(tmp_path, monkeypatch):
  """No npm and no browser: dry run k logs `runs[k]` (the last one again when there are fewer)."""
  monkeypatch.setenv("SHORTS_LOCK", str(tmp_path / "lock"))
  monkeypatch.setattr(m3, "build_scene", lambda scene, build, log: build / "dist")
  runs: list[list[dict]] = []
  calls: list[str] = []

  def node(script, args, log, product):
    assert args[0] == "dry" and args[3] == "30"
    Path(args[2]).write_text(json.dumps({"log": runs[min(len(calls), len(runs) - 1)]}))
    calls.append(args[2])

  monkeypatch.setattr(m3, "node", node)
  return runs


def test_a_chain_that_happens_twice_alike_reports_its_events(tmp_path, scene):
  scene[:] = [[{"x": 0}] * 10 + [{"x": 2}] * 20]
  got = m3.dry(_plan(tmp_path), tmp_path / "dry")
  assert got["events_s"] == {"hit": 10 / 60}
  assert got["take_frames"] == 12 and got["dry_frames"] == 30
  assert json.loads((tmp_path / "dry" / "dry.json").read_text())["log"][10] == {"x": 2}
  assert not (tmp_path / "dry" / "dry2.json").exists()


def test_two_dry_runs_that_differ_are_refused(tmp_path, scene):
  scene[:] = [[{"x": 0}] * 30, [{"x": 0}] * 29 + [{"x": 0.1}]]
  with pytest.raises(m3.SceneError, match="not deterministic"):
    m3.dry(_plan(tmp_path), tmp_path / "dry")


def test_an_event_that_never_happens_is_named_not_a_bare_stop_iteration(tmp_path, scene):
  scene[:] = [[{"x": 0}] * 30]
  with pytest.raises(m3.SceneError, match=r"never happens in the 0\.5 s dry run"):
    m3.dry(_plan(tmp_path), tmp_path / "dry")


def test_the_published_example_director_fails_the_same_way_on_a_chain_that_stops():
  d = m3.load_director(ROOT / "examples/marble3/chain-machine/director.py", "example")
  still = {"chain": [[0.0, 9.7, 0.0]] * 4, "spinner": 0.2, "tray": 0.0, "flood": [[0, 5, 0]]}
  with pytest.raises(m3.SceneError, match="never happens"):
    m3.solve_camera(d, [still] * 120)


def test_the_cli_prints_the_reason_and_exits_2(tmp_path, scene, capsys):
  scene[:] = [[{"x": 0}] * 30]
  code = cli.main(["marble3", "dry", str(_plan(tmp_path)), "--out", str(tmp_path / "dry")])
  assert code == 2
  assert "shorts marble3: the director looked for an event" in capsys.readouterr().err
