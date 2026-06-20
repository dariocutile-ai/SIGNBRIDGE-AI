# -*- mode: python ; coding: utf-8 -*-


a = Analysis(
    ['api_server.py'],
    pathex=[],
    binaries=[],
    datas=[
        ('datos_senas.csv', '.'),
        ('modelo.pkl', '.'),
        ('scaler.pkl', '.'),
        ('model_info.json', '.'),
        ('assets', 'assets'),
    ],
    hiddenimports=[
        'sklearn.ensemble._forest',
        'sklearn.tree._classes',
        'sklearn.preprocessing._data',
        'sklearn.metrics._classification',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
