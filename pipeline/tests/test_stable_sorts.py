"""Every `argsort` a bake calls is stable: numpy's default sort breaks ties
by the CPU it runs on (its SIMD dispatch orders equal keys differently with
AVX-512, AVX2 or neither), and a bake's bytes must not depend on the
machine (ADR 0024). `np.sort` of the values themselves needs no kind: equal
values look the same in any order; `lexsort` is stable by definition."""

import ast
from pathlib import Path

BAKE = Path(__file__).resolve().parents[1] / "bake"


def _unstable_argsorts(source: str) -> list[int]:
    lines = []
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call):
            continue
        name = (
            node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
        )
        if name != "argsort":
            continue
        kind = next((k.value for k in node.keywords if k.arg == "kind"), None)
        if not (isinstance(kind, ast.Constant) and kind.value == "stable"):
            lines.append(node.lineno)
    return lines


def test_the_check_finds_an_unstable_argsort():
    assert _unstable_argsorts("np.argsort(a)\nx.argsort()\nnp.argsort(a, kind='stable')\n") == [
        1,
        2,
    ]


def test_every_bake_argsort_is_stable():
    found = {
        str(path.relative_to(BAKE)): lines
        for path in sorted(BAKE.rglob("*.py"))
        if (lines := _unstable_argsorts(path.read_text()))
    }
    assert found == {}
