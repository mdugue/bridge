"""The facade colour street panoramas show, per Building: the hue and
saturation of its plaster where OpenStreetMap maps no colour (92 % of
Dresden's LoD2 objects, 2026-12). The lightness is not the wall's but the
camera's exposure, so the building bake keeps its palette's lightness and
takes only the photo's hue and saturation (lib/city/photo-colour.ts).

The fetch (facades.fetch, kind "colour") rectifies each panorama onto the
LoD2 walls it sees, as for the traits, and caches per image and wall the
plaster's colour: the median of the brighter half of the smooth upper-wall
pixels the segmentation calls building, the openings cut out
(`facade_measure._holes`). The step decides per Building:

  - a reading counts where it saw at least MIN_M2 of plaster and is not
    foliage (green that slipped past a missing segmentation);
  - a wall in the sun (the sun at the photo's time above SUN_MIN_EL and
    on the wall's side) is read before one in shade: shade is lit by the
    blue sky and reads cool and grey;
  - a wall that is glass or metal (OSM's material, or the photos' glass
    the `windows` step read) is not read: it shows what it mirrors;
  - per sequence (one drive) the median of its readings, and the colour
    stands where at least MIN_SEQ drives lie within AGREE_AB of each
    other in a*b*.

Measured on the Dresden tile 33412_5656 (spike, 2026-12-17): two drives
at the same wall differ by Δab 4.0, two different houses by 11.3; where
both the photo and a mapper's `building:colour` are clearly coloured, the
hues lie within 30° for 73 % of the buildings."""

from __future__ import annotations

import collections
import datetime
import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy import ndimage as ndi

from . import facades
from .common import Tile
from .dop_light import solar_position
from .facade_measure import GROUND_M, PX, SMOOTH_GRAD, _holes, rectify, valid_mask
from .mural_drawing import to_lab, to_rgb
from .osm_buildings import root_of

MIN_M2 = 2.0  # plaster a reading must have seen (m²)
MIN_SEQ = 2  # drives that must agree
AGREE_AB = 5.0  # how close in a*b* a drive must lie to agree
SUN_MIN_EL = 8.0  # the sun this high (°) …
SUN_MIN_COS = 0.25  # … and this far on the wall's side lights it
FOLIAGE_A = -6.0  # a reading this green (a*) and …
FOLIAGE_B = 0.0  # … yellow-green (b* above) is leaves, not plaster


def measure(wall: dict, img: np.ndarray, cls: np.ndarray, rot: np.ndarray, cam: tuple) -> dict:
    """One image's plaster colour on one wall (facades.measure_image's
    measurer for kind "colour"): `m2` the plaster seen, `rgb` its colour
    (sRGB 0–1); only `cov` where too little of
    the upper wall is seen."""
    rgb, res, lat, klass = rectify(wall, img, cls, rot, cam)
    valid = valid_mask(res, lat, klass)
    z_top, z_bot = 0.3, wall["eave"] - GROUND_M
    a, b = int(z_top * PX), int(z_bot * PX)
    upper = valid.copy()
    upper[:a] = False
    upper[b:] = False
    out: dict = {"cov": round(float(upper.sum() / max(1, upper[a:b].size)), 3)}
    if upper.sum() < 2 * PX * PX:
        return out
    lum = ndi.gaussian_filter(rgb.mean(-1), 1.0)
    grad = np.hypot(ndi.sobel(lum, 0), ndi.sobel(lum, 1)) / 8
    plaster = (grad < SMOOTH_GRAD) & upper
    found = _holes(rgb, valid, z_top, z_bot)
    if found is not None:
        plaster &= np.logical_not(found[0])
    px = rgb[plaster]
    if len(px) < PX * PX:
        return out
    lp = px.mean(-1)
    out["m2"] = round(len(px) / PX / PX, 1)
    out["rgb"] = [round(float(v), 4) for v in np.median(px[lp >= np.median(lp)], 0)]
    return out


# --- colour -----------------------------------------------------------------


def lab(rgb) -> np.ndarray:
    """sRGB (0–1) → CIELAB (D65)."""
    return to_lab(np.clip(np.asarray(rgb, float), 0, 1))


def hex_of_lab(v) -> str:
    """CIELAB → `#rrggbb` (clipped into sRGB)."""
    return "#" + "".join(f"{round(float(x) * 255):02x}" for x in to_rgb(np.asarray(v, float)))


def foliage(v) -> bool:
    """Whether a reading's colour (Lab) is leaves, not plaster."""
    return bool(v[1] < FOLIAGE_A and v[2] > FOLIAGE_B)


# --- the sun ----------------------------------------------------------------


def sun(when_ms: float, lon: float, lat: float) -> tuple[float, float]:
    """The sun's elevation and azimuth (° from true north, clockwise) at a
    time (ms since 1970, UTC), by the bakes' one solar position
    (`dop_light.solar_position`)."""
    when = datetime.datetime.fromtimestamp(when_ms / 1000, datetime.UTC)
    az, el = solar_position(when, lon, lat)
    return el, az


def sunlit(normal, el: float, az_grid: float) -> bool:
    """Whether a wall with outward `normal` (grid x, y) is in the sun."""
    s = (math.sin(math.radians(az_grid)), math.cos(math.radians(az_grid)))
    return el > SUN_MIN_EL and normal[0] * s[0] + normal[1] * s[1] > SUN_MIN_COS


# --- the decision -----------------------------------------------------------


def agreed(per_seq: list[np.ndarray]) -> np.ndarray | None:
    """The colour (Lab) at least MIN_SEQ drives agree on: the drive
    farthest from the others' median dropped until every pair lies within
    AGREE_AB (a*b*), the median of those left; None when too few are."""
    left = list(per_seq)
    while len(left) >= MIN_SEQ:
        ab = np.array(left)[:, 1:]
        if max(np.hypot(*(p - q)) for p in ab for q in ab) < AGREE_AB:
            return np.median(np.array(left), 0)
        far = np.hypot(*(ab - np.median(ab, 0)).T)
        left.pop(int(np.argmax(far)))
    return None


def building_colours(readings: list[dict], root: dict[str, str]) -> dict[str, str]:
    """Per Building: the colour its drives agree on, the sunlit readings
    first (`readings`: one per image and wall, with `oid`, `seq`, `lab`,
    `lit`; `root` the Building of each object)."""
    drives: dict[str, dict[str, dict[bool, list]]] = collections.defaultdict(
        lambda: collections.defaultdict(lambda: {True: [], False: []})
    )
    for r in readings:
        oid: str = r["oid"]
        drives[root.get(oid, oid)][r["seq"]][r["lit"]].append(r["lab"])
    out = {}
    for building, seqs in sorted(drives.items()):
        # one colour a drive: its sunlit readings where it has any
        lit = [np.median(v[True], 0) for v in seqs.values() if v[True]]
        every = [np.median(v[True] or v[False], 0) for v in seqs.values()]
        colour = agreed(lit)
        if colour is None:
            colour = agreed(every)
        if colour is not None:
            out[building] = hex_of_lab(colour)
    return out


def readings_of(
    tile: Tile,
    city: dict,
    records: list[dict],
    when: dict[str, float],
    mirrors: frozenset | set = frozenset(),
) -> list[dict]:
    """The cache's readings that count, each with its Lab colour and
    whether its wall was in the sun; none on an object or wall (oid, wi)
    in `mirrors`."""
    normal = {(w["oid"], w["wi"]): w["n"] for w in facades.walls(city)}
    x0, y0, x1, y1 = tile.bounds
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    lon, lat = Transformer.from_crs(tile.epsg, 4326, always_xy=True).transform(cx, cy)
    gamma = facades.grid_convergence(tile.epsg, cx, cy)
    sun_at: dict[str, tuple[float, float]] = {}
    out = []
    for r in records:
        n = normal.get((r["oid"], r["wi"]))
        if r.get("m2", 0) < MIN_M2 or "rgb" not in r or n is None or r["img"] not in when:
            continue
        if r["oid"] in mirrors or (r["oid"], r["wi"]) in mirrors:
            continue
        v = lab(r["rgb"])
        if foliage(v):
            continue
        if r["img"] not in sun_at:
            el, az = sun(when[r["img"]], lon, lat)
            sun_at[r["img"]] = (el, az - math.degrees(gamma))
        out.append(r | {"lab": v, "lit": sunlit(n, *sun_at[r["img"]])})
    return out


def mirrors_of(tile: Tile) -> set:
    """The objects OSM maps as glass or metal and the walls (oid, wi) the
    `windows` step read as glass: their photos show what they mirror."""
    out: set = set()
    osm = tile.out("dlm", f"osmbuild_{tile.id}.json")
    if osm.exists():
        objects = json.loads(osm.read_text()).get("objects", {})
        out |= {k for k, o in objects.items() if o.get("material") in ("glass", "metal")}
    windows = tile.out("dlm", f"windows_{tile.id}.json")
    if windows.exists():
        for walls in json.loads(windows.read_text()).get("buildings", {}).values():
            out |= {(w["oid"], w["wi"]) for w in walls if (w.get("glass") or {}).get("glass")}
    return out


def write(path: Path, buildings: dict[str, str]) -> None:
    doc = {"attribution": facades.ATTRIBUTION, "buildings": dict(sorted(buildings.items()))}
    path.write_text(json.dumps(doc, separators=(",", ":"), sort_keys=True))


def run(tile: Tile) -> None:
    out = tile.out("dlm", f"facadecolour_{tile.id}.json")
    path = facades.colour_path(tile)
    images = facades.images_path(tile)
    if not tile.mapillary:
        write(out, {})
        return
    if not path.exists() or not images.exists():
        if not tile.raw_absent(out, "no facade colour measurements here"):
            write(out, {})
        return
    city = json.loads(tile.cityjson.read_text())
    when = {i["id"]: i["captured_at"] for i in json.loads(images.read_text())["data"]}
    readings = readings_of(tile, city, facades.records(path), when, mirrors_of(tile))
    root = {oid: root_of(city, oid) for oid in {r["oid"] for r in readings}}
    buildings = building_colours(readings, root)
    write(out, buildings)
    lit = sum(r["lit"] for r in readings)
    print(
        f"{tile.id}: {len(buildings)} buildings with a facade colour"
        f" ({len(readings)} readings, {lit} in the sun)"
    )
