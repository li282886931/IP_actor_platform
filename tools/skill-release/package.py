from pathlib import Path
import shutil
import tarfile

root = Path(__file__).resolve().parents[2]
work = Path('/tmp/ruiyin-skills-release')
stage = work / 'release'
stage.mkdir(parents=True, exist_ok=True)
shutil.copytree(root / 'app', stage / 'app', dirs_exist_ok=True,
                ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '._*', '.DS_Store'))
(stage / 'Dockerfile.backend').write_text(
    'FROM ip-actor-backend:interactions-20261222-v2\nCOPY --chown=10001:10001 app /app/app\n')
for name in ('prepare.sh', 'activate.sh'):
    shutil.copy2(Path(__file__).parent / name, stage / name)
with tarfile.open(work / 'release.tar.gz', 'w:gz') as archive:
    for path in sorted(stage.rglob('*')):
        archive.add(path, arcname=str(path.relative_to(stage)), recursive=False)
print('Prepared backend release:', (work / 'release.tar.gz').stat().st_size, 'bytes')
