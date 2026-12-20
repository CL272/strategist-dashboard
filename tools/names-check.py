#!/usr/bin/env python3
"""A name used in pipeline/ but never defined there (20 Dec 2026).

    python3 tools/names-check.py

Why: on 26 Nov 2026 two constants (FINRA_PAGE, FINRA_XLSX) were deleted with the code above them. Each pipeline module runs
inside a try, so from then on the FINRA reader stopped with a NameError on every run, the log said "kept 3 previous", and margin
debt stayed at October for more than three weeks before anyone looked. This check reads each file's syntax tree (no network, no
imports of the modules) and fails on any name that is read and never assigned, imported or defined in that file. Run it after
any change to pipeline/.
"""
import ast
import builtins
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent / "pipeline"
OK = set(dir(builtins)) | {"__file__", "__name__", "__doc__"}
bad = []
for f in sorted(ROOT.glob("*.py")):
    tree = ast.parse(f.read_text())
    if any(isinstance(n, ast.ImportFrom) and any(a.name == "*" for a in n.names) for n in ast.walk(tree)):
        continue   # a star import can define anything
    known = set(OK)
    for n in ast.walk(tree):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            known.add(n.name)
        elif isinstance(n, ast.Import):
            known.update((a.asname or a.name).split(".")[0] for a in n.names)
        elif isinstance(n, ast.ImportFrom):
            known.update(a.asname or a.name for a in n.names)
        elif isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del)):
            known.add(n.id)
        elif isinstance(n, ast.arg):
            known.add(n.arg)
        elif isinstance(n, ast.ExceptHandler) and n.name:
            known.add(n.name)
        elif isinstance(n, (ast.Global, ast.Nonlocal)):
            known.update(n.names)
        elif isinstance(n, ast.MatchAs) and n.name:
            known.add(n.name)
    for n in ast.walk(tree):
        if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id not in known:
            bad.append(f"{f.name}:{n.lineno}: {n.id}")
for b in sorted(set(bad)):
    print("  FAIL  " + b)
print(f"names-check: {len(list(ROOT.glob('*.py')))} files, {len(set(bad))} names used and never defined")
sys.exit(1 if bad else 0)
