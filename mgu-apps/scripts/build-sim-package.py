#!/usr/bin/env python3
"""
Build X5 Sim (`ab_x5sim@<ver>.tgz` + `ab_x5sim@<ver>.mgu`) from its own folder
`apps/ab_x5sim` - the side-by-side HMI/design test app, tracked in Git like
`ab_x5live` and `ab_x5radar`. Existing production apps on the car stay untouched.

Safety properties (enforced, build aborts otherwise):
  - id: "ab_x5sim", title: "X5 Sim", loggingId: "OAXS"
  - autostart: false (only runs when manually opened in iDrive 7)
  - sending default: "off" (does not duplicate telemetry to portal)
  - Overlay appId isolated (no 'ab_x5live' / 'ab_x5radar' in main.js)
  - Strips oap-sdk and injects cyrillic.json + RO/RU RHMI texts
  - The .mgu carries exactly the clean .tgz payload as `source/`
"""
import gzip
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location('build_release', os.path.join(REPO_ROOT, 'scripts', 'build-release.py'))
br = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(br)


def _add_member(tout, member, data):
    """Re-add a tar member with mtime 0 (reproducible archives)."""
    ti = tarfile.TarInfo(name=member.name)
    ti.type = member.type
    ti.mode = member.mode
    ti.mtime = 0
    ti.linkname = member.linkname
    ti.size = len(data) if data is not None else 0
    tout.addfile(ti, io.BytesIO(data) if data is not None else None)


def repack_store_mgu(dist_mgu, clean_tgz, dst_mgu, expected_id, mgu_hmi):
    """Write a Store-grade .mgu: build.py's meta.json / rhmiData / oapgen, but with
    `source/` taken from the clean .tgz, so oap-sdk is gone and the font/texts match."""
    # Everything outside source/ comes from the kit bundle (meta.json, rhmiData, oapgen)
    keep = []
    with tarfile.open(dist_mgu, 'r:gz') as tin:
        for member in tin.getmembers():
            norm = member.name.lstrip('./')
            if norm == 'source' or norm.startswith('source/'):
                continue
            keep.append((member, tin.extractfile(member).read() if member.isfile() else None))

    # The clean package payload, renamed package/... -> source/...
    payload = []
    with tarfile.open(clean_tgz, 'r:gz') as tin:
        for member in tin.getmembers():
            norm = member.name.lstrip('./')
            if not (norm == 'package' or norm.startswith('package/')):
                continue
            name = 'source' + norm[len('package'):]
            payload.append((name, member, tin.extractfile(member).read() if member.isfile() else None))

    with gzip.GzipFile(dst_mgu, 'wb', mtime=0) as gz, tarfile.open(fileobj=gz, mode='w') as tout:
        for member, data in keep:
            if member.name.lstrip('./').split('/')[0] != 'meta.json':
                continue
            _add_member(tout, member, data)
        for name, member, data in payload:
            ti = tarfile.TarInfo(name=name)
            ti.type = member.type
            ti.mode = member.mode
            ti.mtime = 0
            ti.size = len(data) if data is not None else 0
            tout.addfile(ti, io.BytesIO(data) if data is not None else None)
        for member, data in keep:
            if member.name.lstrip('./').split('/')[0] == 'meta.json':
                continue
            _add_member(tout, member, data)

    with tarfile.open(dst_mgu, 'r:gz') as tchk:
        names = tchk.getnames()
        if any('oap-sdk' in n for n in names):
            sys.exit(f'ABORT: oap-sdk leaked into {dst_mgu}')
        assert 'source/javascript/kit/fonts/cyrillic.json' in names, f'cyrillic.json missing in {dst_mgu}'
        meta = json.loads(tchk.extractfile('meta.json').read().decode('utf-8'))
        assert meta.get('id') == expected_id, f'meta id mismatch in {dst_mgu}: {meta.get("id")}'
        pkg = json.loads(tchk.extractfile('source/package.json').read().decode('utf-8'))
        assert pkg.get('mguHmi') == mgu_hmi, f'mguHmi mismatch in {dst_mgu}'


def main():
    app_id = 'ab_x5sim'
    app_dir = os.path.join(REPO_ROOT, 'apps', app_id)
    out_dir = os.path.join(REPO_ROOT, 'release-out')
    os.makedirs(out_dir, exist_ok=True)

    with open(os.path.join(app_dir, 'app.json'), 'r', encoding='utf-8') as f:
        spec = json.load(f)

    # Isolation guards: X5 Sim must never fight the production apps on the car
    if spec.get('id') != app_id:
        sys.exit(f'ABORT: app.json id must be {app_id}, got {spec.get("id")}')
    if spec.get('autostart') is not False:
        sys.exit('ABORT: ab_x5sim must have "autostart": false')
    sending = [s for s in spec.get('settings', []) if s.get('key') == 'sending']
    if not sending or sending[0].get('default') != 'off':
        sys.exit('ABORT: ab_x5sim "sending" default must be "off"')
    with open(os.path.join(app_dir, 'main.js'), 'r', encoding='utf-8') as f:
        main_src = f.read()
    if "'ab_x5live'" in main_src or "'ab_x5radar'" in main_src:
        sys.exit('ABORT: ab_x5sim main.js references a production overlay appId')

    br.scan_dir_for_secrets(app_dir)
    ver = spec['version']
    mgu_hmi = spec.get('mguHmi', ['ID7'])

    # Shared core/tokens.js travels inside the bundle (same as build-release.py)
    core_src = os.path.join(REPO_ROOT, 'core', 'tokens.js')
    if os.path.isfile(core_src):
        os.makedirs(os.path.join(app_dir, 'core'), exist_ok=True)
        shutil.copy2(core_src, os.path.join(app_dir, 'core', 'tokens.js'))

    link_path = os.path.join(br.KIT_ROOT, 'apps', app_id)
    if os.path.islink(link_path):
        os.unlink(link_path)
    elif os.path.exists(link_path):
        sys.exit(f'Refusing to overwrite non-symlink directory: {link_path}')
    os.symlink(app_dir, link_path)
    try:
        subprocess.run(
            ['python3', os.path.join(br.KIT_ROOT, 'kit', 'tools', 'build.py'), app_id],
            cwd=br.KIT_ROOT,
            check=True,
        )
    finally:
        if os.path.islink(link_path):
            os.unlink(link_path)
        shutil.rmtree(os.path.join(app_dir, 'core'), ignore_errors=True)

    dist_tgz = os.path.join(br.KIT_ROOT, 'dist', f'{app_id}@{ver}.tgz')
    dst_tgz = os.path.join(out_dir, f'{app_id}@{ver}.tgz')
    br.repack_store_tgz(dist_tgz, dst_tgz, mgu_hmi)

    dist_mgu = os.path.join(br.KIT_ROOT, 'dist', f'{app_id}@{ver}.mgu')
    dst_mgu = os.path.join(out_dir, f'{app_id}@{ver}.mgu')
    repack_store_mgu(dist_mgu, dst_tgz, dst_mgu, app_id, mgu_hmi)

    sha = br.sha256_file(dst_tgz)
    print(f'SIM_PKG_READY: {dst_tgz} ({os.path.getsize(dst_tgz)/1024:.1f} KiB, sha256={sha[:12]}...)')
    sha_mgu = br.sha256_file(dst_mgu)
    print(f'SIM_MGU_READY: {dst_mgu} ({os.path.getsize(dst_mgu)/1024:.1f} KiB, sha256={sha_mgu[:12]}...)')


if __name__ == '__main__':
    main()
