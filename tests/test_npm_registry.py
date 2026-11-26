import json
from pathlib import Path
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("registry", [
    "https://registry.npmmirror.com",
    "https://registry.example.org/npm/",
])
def test_lockfile_registry_rewrite_preserves_versions_integrity_and_other_sources(tmp_path, registry):
    packages = {
        "": {"name": "workspace", "version": "1.0.0"},
        "node_modules/example": {
            "version": "1.2.3", "integrity": "sha512-unchanged",
            "resolved": "https://bnpm.byted.org/example/-/example-1.2.3.tgz",
        },
        "node_modules/@scope/name": {
            "version": "2.0.0", "integrity": "sha512-scoped",
            "resolved": "https://registry.npmjs.org/@scope/name/-/name-2.0.0.tgz",
        },
        "node_modules/git-source": {
            "resolved": "git+https://github.com/example/package.git#revision",
        },
        "node_modules/custom": {
            "resolved": "https://custom.example.org/package.tgz",
        },
    }
    lock = {"lockfileVersion": 3, "packages": packages}
    path = tmp_path / "package-lock.json"
    path.write_text(json.dumps(lock))
    result = subprocess.run(
        ["node", str(ROOT / "deploy/normalize-npm-lock.cjs"), str(path), registry],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr
    actual = json.loads(path.read_text())
    expected = json.loads(json.dumps(lock))
    expected["packages"]["node_modules/example"]["resolved"] = (
        registry.rstrip("/") + "/example/-/example-1.2.3.tgz"
    )
    expected["packages"]["node_modules/@scope/name"]["resolved"] = (
        registry.rstrip("/") + "/@scope/name/-/name-2.0.0.tgz"
    )
    assert actual == expected
    first_pass = path.read_bytes()
    subprocess.run(
        ["node", str(ROOT / "deploy/normalize-npm-lock.cjs"), str(path), registry],
        check=True, capture_output=True,
    )
    assert path.read_bytes() == first_pass


def test_web_image_normalizes_lockfile_before_installing_dependencies():
    dockerfile = (ROOT / "Dockerfile.web").read_text()
    assert "COPY deploy/normalize-npm-lock.cjs" in dockerfile
    assert dockerfile.index("node /tmp/normalize-npm-lock.cjs") < dockerfile.index("npm ci")
