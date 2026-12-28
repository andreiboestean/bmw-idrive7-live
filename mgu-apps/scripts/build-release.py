#!/usr/bin/env python3
"""
Build clean, SDK-free MGU Store release assets for the unified BMW Live app (ab_x5live).

Follows robertnisipeanu/mgu-store docs/PUBLISHING.md (#1 Releases):
  - Builds ab_x5live via idrive7-apps/kit/tools/build.py (ab_x5radar and ab_x5sim updates are retired)
  - Strips package/node_modules/oap-sdk/ (never redistributes BMW SDK;
    the head unit injects oap-sdk natively from its own stock donor app)
  - Injects the Cyrillic glyph atlas and RO/RU RHMI translations
  - Ensures package/package.json carries "mguHmi": ["ID7"]
  - Outputs ab_x5live@<version>.tgz, ab_x5live.png, mgu-store.json, and SHA256SUMS.txt
    into ./release-out/
  - Fails hard if any secret pattern or oap-sdk file is detected
"""
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPS_DIR = os.path.join(REPO_ROOT, 'apps')
OUT_DIR = os.path.join(REPO_ROOT, 'release-out')
KIT_ROOT = os.environ.get('IDRIVE7_APPS_DIR', os.path.join(os.path.dirname(REPO_ROOT), 'idrive7-apps'))

SECRET_RE = re.compile(
    r'(100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|Bearer\s+[A-Za-z0-9_\-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|BEGIN\s+(?:RSA|OPENSSH|EC)\s+PRIVATE\s+KEY)',
    re.IGNORECASE,
)
VIN_RE = re.compile(r'\bWBA[A-HJ-NPR-Z0-9]{14}\b')


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()


def scan_dir_for_secrets(folder):
    hits = []
    for root, _, files in os.walk(folder):
        for name in files:
            if name.endswith(('.png', '.jpg', '.wasm')):
                continue
            fp = os.path.join(root, name)
            try:
                text = open(fp, 'r', encoding='utf-8', errors='ignore').read()
            except Exception:
                continue
            m = SECRET_RE.search(text) or VIN_RE.search(text)
            if m:
                hits.append((fp, m.group(0)[:24]))
    if hits:
        sys.exit(f'SECURITY ABORT: possible secret found in source: {hits}')


RHMI_RU = {
    'Next tab': 'Следующая вкладка',
    'Send / Refresh': 'Отправить / Обновить',
    'Send logs': 'Отправить логи',
    'Settings': 'Настройки',
    'Position HUD/Bord': 'Позиция HUD/Борд',
    'Next target': 'Следующий элемент',
    'Up': 'Вверх',
    'Down': 'Вниз',
    'Left': 'Влево',
    'Right': 'Вправо',
    'Reset': 'Сброс',
    'Back': 'Назад',
    'Test HUD/Bord': 'Тест HUD/Приборка',
    '+ Camera here': '+ Камера здесь',
    'Mute camera': 'Скрыть камеру',
    'Sync DB': 'Обновить базу',
    'Update DB': 'Обновить базу',
    'Radar service': 'Сервис радара',
    'Red light / Stop line': 'Красный свет / Стоп-линия',
    'Sending': 'Отправка данных',
    'Send location': 'Отправка GPS',
    'Send while driving every': 'Интервал в пути',
    'Parked after standing still': 'Парковка после простоя',
    'B58 cold engine HUD/Bord': 'B58 холодный (HUD/Приборка)',
    'Smart TPMS & 12V HUD/Bord': 'TPMS и 12V (HUD/Приборка)',
    'Language': 'Язык',
    'Colour theme': 'Цветовая тема',
    'Demo data': 'Демо-данные',
    'HUD alerts': 'Оповещения HUD',
    'HUD vertical position': 'Позиция HUD по вертикали',
    'HUD scale': 'Масштаб HUD',
    'Instrument cluster (KOMBI)': 'Приборная панель (KOMBI)',
    'Cluster position': 'Позиция на приборке',
    'Next to native sign (BMW)': 'Рядом со знаком BMW',
    'Warning distance': 'Дистанция предупреждения',
    'Red alert over limit': 'Красный сигнал при превышении',
    'Mobile radar alerts': 'Мобильные радары',
    'Show only when speeding': 'Только при превышении',
    'Audio chime (BMW)': 'Звуковой сигнал (BMW)',
    'Only when speeding': 'Только при превышении',
    'Every camera alert': 'На каждую камеру',
    'MD road limits (OSM)': 'Лимиты дорог MD (OSM)',
    'Permanent (HUD only)': 'Постоянно (только HUD)',
    'Permanent (HUD + KOMBI)': 'Постоянно (HUD + Приборка)',
    'Off (HUD only)': 'Выкл (только HUD)',
}

RHMI_RO = {
    'Next tab': 'Tab urmator',
    'Send / Refresh': 'Trimite / Reincarca',
    'Send logs': 'Trimite loguri',
    'Settings': 'Setari',
    'Position HUD/Bord': 'Pozitie HUD/Bord',
    'Next target': 'Urmatorul element',
    'Up': 'Sus',
    'Down': 'Jos',
    'Left': 'Stanga',
    'Right': 'Dreapta',
    'Reset': 'Resetare',
    'Back': 'Inapoi',
    'Test HUD/Bord': 'Test HUD/Bord',
    '+ Camera here': '+ Camera aici',
    'Mute camera': 'Exclude camera',
    'Sync DB': 'Sincronizare DB',
    'Update DB': 'Actualizare DB',
    'Radar service': 'Serviciu radar',
    'Red light / Stop line': 'Semafor / Stop-linie',
    'Sending': 'Trimitere date',
    'Send location': 'Trimite GPS',
    'Send while driving every': 'Interval in mers',
    'Parked after standing still': 'Parcat dupa oprire',
    'B58 cold engine HUD/Bord': 'B58 rece (HUD/Bord)',
    'Smart TPMS & 12V HUD/Bord': 'TPMS si 12V (HUD/Bord)',
    'Language': 'Limba',
    'Colour theme': 'Tema culori',
    'Demo data': 'Date demo',
    'HUD alerts': 'Alerte HUD',
    'HUD vertical position': 'Pozitie verticala HUD',
    'HUD scale': 'Scala HUD',
    'Instrument cluster (KOMBI)': 'Bord (KOMBI)',
    'Cluster position': 'Pozitie pe bord',
    'Next to native sign (BMW)': 'Langa semnul nativ (BMW)',
    'Warning distance': 'Distanta avertizare',
    'Red alert over limit': 'Alerta rosie peste limita',
    'Mobile radar alerts': 'Radare mobile',
    'Show only when speeding': 'Doar la depasire',
    'Audio chime (BMW)': 'Alerta audio (BMW)',
    'Only when speeding': 'Doar la depasire viteza',
    'Every camera alert': 'La fiecare camera',
    'MD road limits (OSM)': 'Limite drumuri MD (OSM)',
    'Permanent (HUD only)': 'Permanent (doar HUD)',
    'Permanent (HUD + KOMBI)': 'Permanent (HUD + Bord)',
    'Off (HUD only)': 'Oprit (doar HUD)',
}

STORE_TEXTS = {
    'ab_x5cluster': {
        'ro': {
            'title': 'KombiCluster',
            'description': 'Bord digital curbat fullscreen pe KOMBI (G05 45e): harta CarPlay/Waze prin cluster-map-layouts.json, cadrane curbate, widget-uri transparente BC/B58/Media, 100% read-only SOME/IP.',
        },
        'ru': {
            'title': 'KombiCluster',
            'description': 'Полноэкранная приборная панель KOMBI (G05 45e): карта CarPlay/Waze, изогнутые шкалы, прозрачные виджеты BC/B58/Медиа, 100% read-only SOME/IP.',
        },
    },
    'ab_x5live': {
        'ro': {
            'title': 'BMW Live',
            'description': 'Aplicația unificată BMW X5 G05 PHEV (100% read-only): telemetrie live & traseu GPS real (35 m / viraje), alerte radar MD/RO/BG/GR (1.137 camere) + limite OSM MD pe HUD/KOMBI cu sunet nativ BMW, protecție B58 rece / TPMS / 12V, carduri Muzică (HmiMediaState) & Energie (costuri LIFO portal), Briefing (Meteo, BNM, ANRE + grafice istorice) și Vămi MD-RO.',
        },
        'ru': {
            'title': 'BMW Live',
            'description': 'Единое приложение BMW X5 G05 PHEV (100% только чтение): телеметрия и точный GPS-маршрут (35 м / повороты), радар MD/RO/BG/GR (1.137 камер) и лимиты дорог MD на HUD/приборке со штатным звуком BMW, защита холодного B58 / TPMS / 12V, карточки Музыка и Энергия, Сводка (Погода, НБМ, ANRE + графики цен) и границы MD-RO.',
        },
    },
}


def repack_store_tgz(src_tgz, dst_tgz, mgu_hmi, map_layouts_src=None):
    """Strip node_modules/oap-sdk, inject cyrillic.json + RO/RU RHMI texts, and ensure mguHmi."""
    cyr_src = os.path.join(KIT_ROOT, 'kit', 'localization', 'fonts', 'cyrillic-ru.json')
    has_sdk = False
    has_cyr = False
    with tarfile.open(src_tgz, 'r:gz') as tin:
        with gzip.GzipFile(dst_tgz, 'wb', mtime=0) as gz, tarfile.open(fileobj=gz, mode='w') as tout:
            for member in tin.getmembers():
                norm = member.name.lstrip('./')
                if norm == 'package/node_modules/oap-sdk' or norm.startswith('package/node_modules/oap-sdk/'):
                    continue
                if norm == 'package/node_modules' and member.isdir():
                    continue
                # Local backups (*.bak-YYYYMMDD-*) never ship.
                if '.bak-' in norm.rsplit('/', 1)[-1]:
                    continue
                # kit/locales/: the kit's source catalogs; at run time it reads only kit/locale.json (~400 KB saved)
                if norm == 'package/javascript/kit/locales' or norm.startswith('package/javascript/kit/locales/'):
                    continue
                if norm == 'package/javascript/kit/fonts/cyrillic.json':
                    has_cyr = True
                if norm == 'package/package.json' and member.isfile():
                    raw = tin.extractfile(member).read().decode('utf-8')
                    pkg = json.loads(raw)
                    pkg['mguHmi'] = mgu_hmi
                    if map_layouts_src and os.path.isfile(map_layouts_src):
                        files = pkg.get('files')
                        if isinstance(files, list) and 'cluster-map-layouts.json' not in files:
                            files.append('cluster-map-layouts.json')
                    data = (json.dumps(pkg, indent=2, ensure_ascii=False) + '\n').encode('utf-8')
                    ti = tarfile.TarInfo(name=member.name)
                    ti.size = len(data)
                    ti.mode = 0o644
                    ti.mtime = 0
                    tout.addfile(ti, io.BytesIO(data))
                elif norm.endswith('/texts/ru_RU.json') and member.isfile():
                    raw = json.loads(tin.extractfile(member).read().decode('utf-8'))
                    translated = {k: RHMI_RU.get(v, v) for k, v in raw.items()}
                    data = json.dumps(translated, ensure_ascii=False).encode('utf-8')
                    ti = tarfile.TarInfo(name=member.name)
                    ti.size = len(data)
                    ti.mode = 0o644
                    ti.mtime = 0
                    tout.addfile(ti, io.BytesIO(data))
                elif norm.endswith('/texts/ro_RO.json') and member.isfile():
                    raw = json.loads(tin.extractfile(member).read().decode('utf-8'))
                    translated = {k: RHMI_RO.get(v, v) for k, v in raw.items()}
                    data = json.dumps(translated, ensure_ascii=False).encode('utf-8')
                    ti = tarfile.TarInfo(name=member.name)
                    ti.size = len(data)
                    ti.mode = 0o644
                    ti.mtime = 0
                    tout.addfile(ti, io.BytesIO(data))
                elif norm == 'package/javascript/kit/display.js' and member.isfile():
                    raw_js = tin.extractfile(member).read().decode('utf-8')
                    old_clip = 'if (hx > 0) c.clip(0, 0, hx, HMI.colEnd - pl.y).clear(0).noclip();'
                    new_clip = (
                        'if (hx > 0) { '
                        'if (hx > 108) c.fillRect(108, 0, hx - 108, FULL.headH, HMI.headBg); '
                        'c.clip(0, 0, Math.min(hx, 108), FULL.headH).clear(0).noclip(); '
                        'if (HMI.colEnd - pl.y > FULL.headH) c.clip(0, FULL.headH, hx, HMI.colEnd - pl.y - FULL.headH).clear(0).noclip(); '
                        '}'
                    )
                    assert old_clip in raw_js, f'display.js header cutout line not found in {src_tgz}'
                    patched_js = raw_js.replace(old_clip, new_clip, 1)
                    bot_fill = 'if (hx > 0 && by > HMI.colEnd - pl.y) c.fillRect(0, HMI.colEnd - pl.y, hx, by - (HMI.colEnd - pl.y), HMI.headBg);'
                    if bot_fill not in patched_js:
                        patched_js = patched_js.replace(new_clip, new_clip + '\n        ' + bot_fill, 1)
                    data = patched_js.encode('utf-8')
                    ti = tarfile.TarInfo(name=member.name)
                    ti.size = len(data)
                    ti.mode = 0o644
                    ti.mtime = 0
                    tout.addfile(ti, io.BytesIO(data))
                else:
                    fileobj = tin.extractfile(member) if member.isfile() else None
                    member.mtime = 0
                    tout.addfile(member, fileobj)

            # Bundle compact 53 KB Cyrillic glyph atlas so Russian renders natively on Canvas/HUD/KOMBI
            if not has_cyr and os.path.isfile(cyr_src):
                cyr_bytes = open(cyr_src, 'rb').read()
                ti = tarfile.TarInfo(name='package/javascript/kit/fonts/cyrillic.json')
                ti.size = len(cyr_bytes)
                ti.mode = 0o644
                ti.mtime = 0
                tout.addfile(ti, io.BytesIO(cyr_bytes))
                has_cyr = True

            if map_layouts_src and os.path.isfile(map_layouts_src):
                ml_bytes = open(map_layouts_src, 'rb').read()
                ti = tarfile.TarInfo(name='package/cluster-map-layouts.json')
                ti.size = len(ml_bytes)
                ti.mode = 0o644
                ti.mtime = 0
                tout.addfile(ti, io.BytesIO(ml_bytes))

    # Verify zero oap-sdk, cyrillic.json present, and valid mguHmi
    with tarfile.open(dst_tgz, 'r:gz') as tchk:
        names = tchk.getnames()
        for n in names:
            if 'oap-sdk' in n:
                has_sdk = True
        if has_sdk:
            sys.exit(f'ABORT: oap-sdk leaked into {dst_tgz}')
        assert 'package/javascript/kit/fonts/cyrillic.json' in names, f'cyrillic.json missing in {dst_tgz}'
        pkg = json.loads(tchk.extractfile('package/package.json').read().decode('utf-8'))
        assert pkg.get('mguHmi') == mgu_hmi, f'mguHmi mismatch in {dst_tgz}'
        if map_layouts_src and os.path.isfile(map_layouts_src):
            assert 'package/cluster-map-layouts.json' in names, f'cluster-map-layouts.json missing in {dst_tgz}'


def main():
    if not os.path.isdir(KIT_ROOT):
        sys.exit(f'idrive7-apps toolkit not found at {KIT_ROOT} (set IDRIVE7_APPS_DIR)')

    # Boot BMW Live in the simulator (background + screen start + renders) before packaging:
    # unit tests never call start(), which is how the 0.4.20 blank screen shipped.
    smoke = subprocess.run(['node', os.path.join(REPO_ROOT, 'tests', 'sim_smoke.js')], cwd=REPO_ROOT)
    if smoke.returncode != 0:
        sys.exit('ABORT: simulator smoke test failed (see output above); nothing was built')

    # Empty release-out in place (never remove the folder itself): the portal container bind-mounts it,
    # and a recreated folder would leave the container looking at the old, deleted one.
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in os.listdir(OUT_DIR):
        p = os.path.join(OUT_DIR, name)
        if os.path.isdir(p) and not os.path.islink(p):
            shutil.rmtree(p)
        else:
            os.unlink(p)

    store_meta = {'apps': {}}
    checksums = []

    # Strictly <= 2 production apps on HU_MGU: BMW Live (ab_x5live) + KombiCluster (ab_x5cluster).
    # Standalone ab_x5radar (0.3.14) and ab_x5sim (0.4.10) updates remain retired permanently.
    app_ids = [a for a in ('ab_x5live', 'ab_x5cluster') if os.path.isfile(os.path.join(APPS_DIR, a, 'app.json'))]
    if not app_ids:
        sys.exit('No apps found under apps/')

    for app_id in app_ids:
        app_dir = os.path.join(APPS_DIR, app_id)
        scan_dir_for_secrets(app_dir)
        spec = json.load(open(os.path.join(app_dir, 'app.json'), encoding='utf-8'))
        ver = spec['version']
        if app_id == 'ab_x5sim':
            # the test app must never run on its own or send telemetry next to the production app
            sending = [s for s in spec.get('settings', []) if s.get('key') == 'sending']
            if spec.get('autostart') is not False or not sending or sending[0].get('default') != 'off':
                sys.exit('ABORT: ab_x5sim must keep "autostart": false and "sending" default "off"')
        mgu_hmi = spec.get('mguHmi', ['ID7'])

        # Sync shared core/tokens.js into app_dir/core/ for MGU bundle
        core_src = os.path.join(REPO_ROOT, 'core', 'tokens.js')
        core_dst_dir = os.path.join(app_dir, 'core')
        core_dst = os.path.join(core_dst_dir, 'tokens.js')
        if os.path.isfile(core_src):
            os.makedirs(core_dst_dir, exist_ok=True)
            shutil.copy2(core_src, core_dst)

        # Point idrive7-apps/apps/<id> temporarily to this repo's clean app folder
        link_path = os.path.join(KIT_ROOT, 'apps', app_id)
        prev_target = os.readlink(link_path) if os.path.islink(link_path) else None
        if os.path.islink(link_path):
            os.unlink(link_path)
        elif os.path.exists(link_path):
            sys.exit(f'Refusing to overwrite non-symlink directory: {link_path}')
        os.symlink(app_dir, link_path)

        try:
            subprocess.run(
                ['python3', os.path.join(KIT_ROOT, 'kit', 'tools', 'build.py'), app_id],
                cwd=KIT_ROOT,
                check=True,
            )
        finally:
            if os.path.isdir(core_dst_dir):
                shutil.rmtree(core_dst_dir, ignore_errors=True)
            if os.path.islink(link_path):
                os.unlink(link_path)
            if prev_target:
                os.symlink(prev_target, link_path)

        built_tgz = os.path.join(KIT_ROOT, 'dist', f'{app_id}@{ver}.tgz')
        out_tgz = os.path.join(OUT_DIR, f'{app_id}@{ver}.tgz')
        if app_id == 'ab_x5cluster':
            mode_opt = [st for st in spec.get('settings', []) if st.get('key') == 'mode']
            if not mode_opt or mode_opt[0].get('default') != 'off':
                sys.exit('ABORT: ab_x5cluster must default mode="off" for initial safety')
        ml_src = os.path.join(app_dir, 'cluster-map-layouts.json')
        repack_store_tgz(built_tgz, out_tgz, mgu_hmi, ml_src if os.path.isfile(ml_src) else None)
        tgz_sha = sha256_file(out_tgz)
        checksums.append((tgz_sha, os.path.basename(out_tgz)))

        entry = {
            'title': spec['title'],
            'description': spec.get('description', spec['title']),
            'author': 'Andrei B.',
            'mguHmi': mgu_hmi,
        }
        if app_id in STORE_TEXTS:
            entry['texts'] = STORE_TEXTS[app_id]

        icon_src = os.path.join(app_dir, 'icon.png')
        if os.path.isfile(icon_src):
            icon_name = f'{app_id}.png'
            icon_dst = os.path.join(OUT_DIR, icon_name)
            shutil.copyfile(icon_src, icon_dst)
            icon_sha = sha256_file(icon_dst)
            entry['icon'] = icon_name
            entry['iconSha256'] = icon_sha
            checksums.append((icon_sha, icon_name))

        store_meta['apps'][app_id] = entry
        size_kb = os.path.getsize(out_tgz) / 1024
        max_kb = 4096 if app_id == 'ab_x5cluster' else 1600
        if size_kb > max_kb:
            sys.exit(f'ABORT: package {size_kb:.0f} KiB > {max_kb} KiB budget')
        print(f'READY: {os.path.basename(out_tgz)} ({size_kb:.1f} KiB, SDK stripped, sha256={tgz_sha[:12]}...)')

    meta_path = os.path.join(OUT_DIR, 'mgu-store.json')
    with open(meta_path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(store_meta, f, indent=2, ensure_ascii=False)
        f.write('\n')
    checksums.append((sha256_file(meta_path), 'mgu-store.json'))

    sums_path = os.path.join(OUT_DIR, 'SHA256SUMS.txt')
    with open(sums_path, 'w', encoding='utf-8', newline='\n') as f:
        for h, name in checksums:
            f.write(f'{h}  {name}\n')

    print(f'\nAll MGU Store release assets written to: {OUT_DIR}')


if __name__ == '__main__':
    main()
