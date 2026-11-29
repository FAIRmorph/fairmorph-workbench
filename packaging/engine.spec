# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_data_files, collect_submodules, copy_metadata

# PyInstaller provides SPECPATH (the directory of this spec file).
entrypoint = os.path.join(SPECPATH, "engine_entrypoint.py")

# Engine contracts, package metadata and all Engine submodules.
datas = collect_data_files('fairmorph_engine')
datas += copy_metadata('fairmorph_engine')
hiddenimports = collect_submodules('fairmorph_engine')

a = Analysis(
    [entrypoint],
    pathex=[SPECPATH],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'notebook', 'pytest'],
    noarchive=False,
    optimize=0,
)

pyz = PYZ(a.pure, a.zipped_data)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='fairmorph-engine',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name='engine',
)