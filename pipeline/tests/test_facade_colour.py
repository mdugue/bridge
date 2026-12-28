import datetime
import json

import numpy as np
import pytest

from bake.facade_colour import (
    agreed,
    building_colours,
    foliage,
    hex_of_lab,
    lab,
    sun,
    sunlit,
)


def test_a_colour_goes_to_lab_and_back():
    for hexa in ("#e9dec9", "#b86f50", "#808080", "#ffffff"):
        rgb = [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        assert hex_of_lab(lab(rgb)) == hexa


def test_the_sun_stands_south_and_high_at_a_dresden_midsummer_noon():
    noon = datetime.datetime(2026, 6, 21, 11, 7, tzinfo=datetime.UTC).timestamp() * 1000
    el, az = sun(noon, 13.74, 51.05)
    assert el == pytest.approx(62.4, abs=0.5)
    assert az == pytest.approx(180, abs=3)
    night = datetime.datetime(2026, 6, 21, 23, 0, tzinfo=datetime.UTC).timestamp() * 1000
    assert sun(night, 13.74, 51.05)[0] < 0


def test_a_wall_facing_the_sun_is_lit_and_one_facing_away_is_not():
    assert sunlit((0.0, -1.0), 40, 180)
    assert not sunlit((0.0, 1.0), 40, 180)
    assert not sunlit((0.0, -1.0), 5, 180)  # too low


def test_leaves_are_no_plaster():
    assert foliage(lab([0.35, 0.5, 0.25]))
    assert not foliage(lab([0.85, 0.75, 0.55]))  # ochre
    assert not foliage(lab([0.6, 0.62, 0.64]))  # grey


def test_two_drives_must_agree():
    ochre = np.array([75.0, 8.0, 30.0])
    assert agreed([ochre]) is None
    assert agreed([ochre, ochre + [0, 1, -1]]) is not None
    assert agreed([ochre, np.array([75.0, -10.0, -10.0])]) is None
    # one drive off, two on: the two decide
    two = agreed([ochre, ochre + [2, 1, 1], np.array([60.0, -5.0, -20.0])])
    assert two is not None
    assert np.hypot(*(two[1:] - ochre[1:])) < 2


def _reading(oid, seq, rgb, lit):
    return {"oid": oid, "seq": seq, "lab": lab(rgb), "lit": lit}


def test_the_sun_is_read_before_the_shade_and_parts_join_their_building():
    ochre, blue_grey = [0.85, 0.72, 0.5], [0.6, 0.64, 0.72]
    rs = [
        _reading("part1", "s1", ochre, True),
        _reading("part2", "s2", ochre, True),
        _reading("part1", "s3", blue_grey, False),
        _reading("part2", "s4", blue_grey, False),
        _reading("part2", "s5", blue_grey, False),
    ]
    got = building_colours(rs, {"part1": "house", "part2": "house"})
    assert list(got) == ["house"]
    assert np.hypot(*(lab(_rgb(got["house"]))[1:] - lab(ochre)[1:])) < 1
    # in shade alone, the shade's colour stands
    shade = building_colours(rs[2:], {"part1": "house", "part2": "house"})
    assert np.hypot(*(lab(_rgb(shade["house"]))[1:] - lab(blue_grey)[1:])) < 1


def test_one_drive_alone_gives_no_colour():
    rs = [_reading("a", "s1", [0.8, 0.7, 0.5], True), _reading("a", "s1", [0.8, 0.7, 0.5], True)]
    assert building_colours(rs, {}) == {}


def _rgb(hexa):
    return [int(hexa[i : i + 2], 16) / 255 for i in (1, 3, 5)]


def test_two_drives_agree_only_within_agree_ab_of_each_other():
    a = np.array([70.0, 5.0, 20.0])
    assert agreed([a, a + [0, 0, -4]]) is not None
    # 9 apart: each lies within AGREE_AB of their midpoint, yet they differ
    assert agreed([a, a + [0, 0, -9]]) is None
    # a third drive far off is dropped, the two near ones stand
    got = agreed([a, a + [0, 1, 0], a + [0, 20, 0]])
    assert got is not None and abs(got[1] - 5.5) < 1


def test_glass_and_metal_walls_are_not_read(tmp_path):
    from types import SimpleNamespace

    from bake.facade_colour import mirrors_of

    (tmp_path / "dlm").mkdir()
    (tmp_path / "dlm" / "osmbuild_t.json").write_text(
        json.dumps({"objects": {"a": {"material": "glass"}, "b": {"material": "brick"}}})
    )
    (tmp_path / "dlm" / "windows_t.json").write_text(
        json.dumps(
            {
                "buildings": {
                    "c": [
                        {"oid": "c", "wi": 0, "glass": {"glass": True}},
                        {"oid": "c", "wi": 1, "glass": {"glass": False}},
                    ]
                }
            }
        )
    )
    tile = SimpleNamespace(id="t", out=lambda folder, name: tmp_path / folder / name)
    assert mirrors_of(tile) == {"a", ("c", 0)}
