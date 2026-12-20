from pathlib import Path

import pytest
from shortkit.products import configure

ROOT = Path(__file__).resolve().parents[1]
configure([ROOT])


@pytest.fixture(autouse=True)
def data(tmp_path, monkeypatch):
  monkeypatch.setenv("SHORTKIT_PRODUCT_ROOTS", str(ROOT))
  configure([])
  monkeypatch.setenv("SHORTS_DATA", str(tmp_path / "data"))
  monkeypatch.delenv("SHORTS_MUSIC_HOME", raising=False)
  monkeypatch.delenv("SHORTS_BROWSER_DIR", raising=False)
  return tmp_path / "data"
