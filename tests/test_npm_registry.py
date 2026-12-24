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


def test_docker_context_keeps_shared_domain_and_runtime_report_templates():
    from pathlib import PurePosixPath

    web = (ROOT / "Dockerfile.web").read_text()
    workdir = PurePosixPath(next(line.split()[1] for line in web.splitlines() if line.startswith("WORKDIR ")))
    for folder, sample in (("services", "domain.js"), ("pen", "brandLayout.json"), ("static", "icons/activity-speaker.svg")):
        shared = f"ip_actor_uniapp_x/{folder}"
        assert (ROOT / shared / sample).is_file()
        assert f"COPY {shared}/ ../{shared}/" in web
    assert f"COPY --from=build {workdir / 'dist'}" in web
    ignore = (ROOT / ".dockerignore").read_text()
    for extension in ("docx", "xlsx"):
        assert ignore.index(f"**/*.{extension}") < ignore.index(f"!app/documents/templates/R*.{extension}")
