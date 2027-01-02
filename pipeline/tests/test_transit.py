"""The timetable trams (transit.py) on a synthetic feed: the cut to the
site's trams, the days picked, the way along the tracks, the file."""

import datetime
import json
import zipfile
from pathlib import Path

from pyproj import Transformer

from bake import transit as T

EPSG = 25833
# A double track east–west at y = 1000 (north: westbound) and y = 996
# (south: eastbound), 1 km long, and a branch north from x = 500.
TRACKS = [
    ([[0.0, 996.0], [500.0, 996.0], [1000.0, 996.0]], False),
    ([[1000.0, 1000.0], [500.0, 1000.0], [0.0, 1000.0]], False),
    ([[500.0, 1000.0], [500.0, 1400.0]], True),
]
ORIGIN = (400_000.0, 5_650_000.0)


def _lonlat(x: float, y: float) -> tuple[float, float]:
    back = Transformer.from_crs(EPSG, 4326, always_xy=True)
    return back.transform(ORIGIN[0] + x, ORIGIN[1] + y)


def _feed_zip(path: Path) -> Path:
    stops = {
        # the eastbound platforms stand south of the track pair
        "a_e": (10, 990),
        "b_e": (990, 990),
        # the westbound ones north of it
        "b_w": (990, 1006),
        "a_w": (10, 1006),
        "far": (5000, 5000),  # off the site
    }
    rows = {
        "agency.txt": "agency_id,agency_name\n71,Verkehrsverbund Oberelbe\n",
        "routes.txt": "route_id,agency_id,route_short_name,route_type\nr11,71,11,0\nbus,71,62,3\n",
        "stops.txt": "stop_id,stop_name,stop_lat,stop_lon\n"
        + "".join(
            f"{sid},{sid},{_lonlat(*xy)[1]},{_lonlat(*xy)[0]}\n" for sid, xy in stops.items()
        ),
        "trips.txt": "route_id,service_id,trip_id\nr11,wk,t1\nr11,wk,t2\nr11,sa,t3\nbus,wk,b1\n",
        "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\n"
        "t1,08:00:00,08:00:00,a_e,0\nt1,08:03:00,08:03:30,b_e,1\nt1,08:20:00,08:20:00,far,2\n"
        "t2,24:10:00,24:10:00,b_w,0\nt2,24:13:00,24:13:00,a_w,1\n"
        "t3,09:00:00,09:00:00,a_e,0\nt3,09:03:00,09:03:00,b_e,1\n"
        "b1,08:00:00,08:00:00,a_e,0\nb1,08:05:00,08:05:00,b_e,1\n",
        "calendar.txt": "monday,tuesday,wednesday,thursday,friday,saturday,sunday,"
        "start_date,end_date,service_id\n"
        "1,1,1,1,1,0,0,20261001,20261031,wk\n0,0,0,0,0,1,0,20261001,20261031,sa\n",
        # 3 October is a holiday: no Saturday service
        "calendar_dates.txt": "service_id,date,exception_type\nsa,20261003,2\n",
    }
    with zipfile.ZipFile(path, "w") as z:
        for name, text in rows.items():
            # dated, as a feed's tables are: the days are counted from it
            z.writestr(zipfile.ZipInfo(name, (2026, 10, 1, 4, 0, 0)), text)
    return path


def _site():
    x0, y0 = ORIGIN
    return (x0, y0, x0 + 2000, y0 + 2000)


def _tracks():
    return T.Tracks(
        [([[ORIGIN[0] + x, ORIGIN[1] + y] for x, y in coords], b) for coords, b in TRACKS]
    )


def test_seconds_run_past_midnight():
    assert T.gtfs_seconds("25:07:00") == 90_420
    assert T.gtfs_seconds("08:03:30") == 29_010


def test_the_feed_is_cut_to_the_sites_trams(tmp_path):
    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    assert set(feed["routes"].values()) == {"11"}
    assert set(feed["trips"]) == {"t1", "t2", "t3"}
    assert "far" not in feed["stops"]
    assert [r[1] for r in feed["trips"]["t1"]["times"]] == ["a_e", "b_e", "far"]
    assert feed["trips"]["t2"]["times"][0][2] == 87_000


def test_a_holiday_saturday_loses_to_the_next(tmp_path):
    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    days = T.pick_days(feed, datetime.date(2026, 10, 1))
    assert days["saturday"] == datetime.date(2026, 10, 10)
    assert T.kind_of(days["weekday"]) == "weekday"
    assert "sunday" not in days


def test_a_tram_keeps_to_the_track_beside_its_platform():
    tracks = _tracks()
    x0, y0 = ORIGIN
    east = tracks.leg((x0 + 10, y0 + 990), (x0 + 990, y0 + 990))
    west = tracks.leg((x0 + 990, y0 + 1006), (x0 + 10, y0 + 1006))
    assert east is not None and west is not None
    assert {round(tracks.xy[n][1] - y0) for n in east} == {996}
    assert {round(tracks.xy[n][1] - y0) for n in west} == {1000}


def test_no_track_near_a_platform_no_leg():
    tracks = _tracks()
    x0, y0 = ORIGIN
    assert tracks.leg((x0 + 10, y0 + 990), (x0 + 990, y0 + 1300)) is None


def test_the_timetable_of_each_kind_of_day(tmp_path):
    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    days = {"weekday": datetime.date(2026, 10, 1), "saturday": datetime.date(2026, 10, 10)}
    doc, names = T.build_timetable(feed, _tracks(), days)
    assert doc["routes"] == ["11"]
    # eastbound and westbound are two patterns; t3 runs t1's with times
    # of its own (no stand at b)
    assert len(doc["patterns"]) == 2
    east = doc["patterns"][0]
    # from the track vertex nearest one platform to the next's
    assert east["at"] == [0, 1000]
    # the leg off the site ends the trip: t1 runs its two stops on the site
    weekday = doc["days"]["weekday"]["trips"]
    assert [start for _, start in weekday] == [28_800, 87_000]
    profile = doc["profiles"][weekday[0][0]]
    assert profile["t"] == [0, 0, 180, 210]
    [(saturday, start)] = doc["days"]["saturday"]["trips"]
    assert start == 32_400
    assert doc["profiles"][saturday] == {"pattern": 0, "t": [0, 0, 180, 180]}
    # the names stand beside the file, by its patterns and profiles: t1
    # goes on to a stop off the site, t3 ends on it
    called = names["stops"]
    assert [called[i] for i in names["patterns"][0]] == ["a_e", "b_e"]
    assert [called[i] for i in names["patterns"][1]] == ["b_w", "a_w"]
    assert called[names["towards"][weekday[0][0]]] == "far"
    assert called[names["towards"][saturday]] == "b_e"


def test_a_bridge_track_is_marked_on_its_pattern():
    tracks = _tracks()
    x0, y0 = ORIGIN
    run = [
        ("s", 0, 0, tracks.leg((x0 + 10, y0 + 990), (x0 + 505, y0 + 1390))),
        ("t", 60, 60, None),
    ]
    coords, at, bridge = T.pattern_geometry(run, tracks)
    assert bridge, "the branch is a bridge"
    first, last = bridge[0]
    assert coords[first][0] == x0 + 500 and coords[last][1] > y0 + 1300
    assert at[0] == 0


def test_the_days_count_from_the_feeds_date_or_its_first_service_day(tmp_path):
    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    assert feed["published"] == "2026-10-01"
    assert T.feed_date({**feed, "published": "2026-10-05"}) == datetime.date(2026, 10, 5)
    # a zip without dates: the calendar's first day
    assert T.feed_date({**feed, "published": "1980-01-01"}) == datetime.date(2026, 10, 1)


class _NoClock(datetime.date):
    @classmethod
    def today(cls):
        raise AssertionError("the timetable bake read the clock")


def test_the_file_is_written(tmp_path, monkeypatch):
    raw = tmp_path / "raw" / "sn"
    data = tmp_path / "data"
    # the feed is shared by every provider: beside their raw folders
    gtfs = tmp_path / "raw" / "gtfs"
    gtfs.mkdir(parents=True)
    _feed_zip(gtfs / "nv_free.zip")
    (data / "dlm").mkdir(parents=True)
    tracks = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"k": "track", **({"bridge": 1} if b else {})},
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[ORIGIN[0] + x, ORIGIN[1] + y] for x, y in coords],
                },
            }
            for coords, b in TRACKS
        ],
    }
    (data / "dlm" / "tram_t.geojson").write_text(json.dumps(tracks))
    # the days are counted from the feed's date: the same feed bakes the
    # same file on any day
    monkeypatch.setattr(datetime, "date", _NoClock)
    T.run_site(raw, data, _site(), EPSG)
    out = data / "transit" / "trams.json"
    doc = json.loads(out.read_text())
    assert "DELFI" in doc["attribution"] and "OpenStreetMap" in doc["attribution"]
    assert doc["days"]["weekday"]["date"] == "2026-10-01"
    names = json.loads((data / "transit" / "tram-stops.json").read_text())
    assert "DELFI" in names["attribution"]
    assert len(names["patterns"]) == len(doc["patterns"])
    assert len(names["towards"]) == len(doc["profiles"])
    # the filtered feed is cached beside the raw one
    assert list(gtfs.glob("trams_*.json"))


# --- V26: who runs each line --------------------------------------------------


def test_the_feed_names_each_routes_agency(tmp_path):
    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    assert feed["agencies"] == {"r11": "Verkehrsverbund Oberelbe"}


def test_a_line_is_run_by_the_agency_of_most_of_its_routes():
    feed = {
        "routes": {"a": "1", "b": "1", "c": "1", "d": "2"},
        "agencies": {"a": "LVB", "b": "LVB", "c": "Regiobus", "d": "Regiobus"},
    }
    names, index = T.route_agencies(feed, ["1", "2"])
    assert names == ["LVB", "Regiobus"]
    assert index == [0, 1]
    # a cut from before the agencies: one unnamed operator
    assert T.route_agencies({"routes": {"a": "1"}}, ["1"]) == ([""], [0])


def test_the_timetable_carries_its_operators(tmp_path):
    import datetime

    feed = T.site_trams(_feed_zip(tmp_path / "f.zip"), _site(), EPSG)
    doc, _ = T.build_timetable(feed, _tracks(), {"weekday": datetime.date(2026, 10, 1)})
    assert doc["agencies"] == ["Verkehrsverbund Oberelbe"]
    assert doc["routeAgency"] == [0] * len(doc["routes"])


def test_a_cached_cut_without_agencies_is_derived_again(tmp_path):
    _feed_zip(tmp_path / "nv_free.zip")
    key = "_".join(f"{v:.0f}" for v in _site())
    stale = tmp_path / f"trams_{key}.json"
    stale.write_text(json.dumps({"routes": {}, "trips": {}, "stops": {}}))
    feed = T.cached_site_trams(tmp_path, _site(), EPSG)
    assert feed is not None and feed["agencies"] == {"r11": "Verkehrsverbund Oberelbe"}
    assert "agencies" in json.loads(stale.read_text())


def test_a_zip_whose_entries_carry_no_date_counts_as_1980(tmp_path):
    path = tmp_path / "undated.zip"
    with zipfile.ZipFile(path, "w") as z:
        info = zipfile.ZipInfo("stops.txt")
        info.date_time = (1980, 0, 0, 0, 0, 0)
        z.writestr(info, "stop_id\n")
    with zipfile.ZipFile(path) as z:
        assert T._zip_date(z) == datetime.date(1980, 1, 1)
    empty = tmp_path / "empty.zip"
    zipfile.ZipFile(empty, "w").close()
    with zipfile.ZipFile(empty) as z:
        assert T._zip_date(z) == datetime.date(1980, 1, 1)
