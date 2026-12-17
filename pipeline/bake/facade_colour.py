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
  - per sequence (one drive) the median of its readings, and the colour
    stands where at least MIN_SEQ drives agree within AGREE_AB in a*b*.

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
from .facade_measure import GROUND_M, PX, _holes, rectify, valid_mask
from .osm_buildings import root_of

MIN_M2 = 2.0  # plaster a reading must have seen (m²)
MIN_SEQ = 2  # drives that must agree
AGREE_AB = 5.0  # how close in a*b* a drive must lie to agree
SUN_MIN_EL = 8.0  # the sun this high (°) …
SUN_MIN_COS = 0.25  # … and this far on the wall's side lights it
SMOOTH = 0.012  # the luminance gradient a plaster pixel stays under
FOLIAGE_A = -6.0  # a reading this green (a*) and …
FOLIAGE_B = 0.0  # … yellow-green (b* above) is leaves, not plaster


def measure(wall: dict, img: np.ndarray, cls: np.ndarray, rot: np.ndarray, cam: tuple) -> dict:
    """One image's plaster colour on one wall (facades.measure_image's
    measurer for kind "colour"): `m2` the plaster seen, `rgb` its colour
    (sRGB 0–1), `res` the metres a pixel; only `cov` where too little of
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
    out["res"] = round(float(np.median(res[upper])), 3)
    lum = ndi.gaussian_filter(rgb.mean(-1), 1.0)
    grad = np.hypot(ndi.sobel(lum, 0), ndi.sobel(lum, 1)) / 8
    plaster = (grad < SMOOTH) & upper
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

_M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
_WHITE = np.array([0.95047, 1.0, 1.08883])


def lab(rgb) -> np.ndarray:
    """sRGB (0–1) → CIELAB (D65)."""
    c = np.clip(np.asarray(rgb, float), 0, 1)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = lin @ _M.T / _WHITE
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack(
        [116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1
    )


def hex_of_lab(v) -> str:
    """CIELAB → `#rrggbb` (clipped into sRGB)."""
    L, a, b = (float(x) for x in v)
    fy = (L + 16) / 116
    f = np.array([fy + a / 500, fy, fy - b / 200])
    xyz = np.where(f**3 > 216 / 24389, f**3, (116 * f - 16) / (24389 / 27)) * _WHITE
    lin = np.linalg.solve(_M, xyz)
    c = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * np.clip(lin, 0, None) ** (1 / 2.4) - 0.055)
    return "#" + "".join(f"{round(float(np.clip(x, 0, 1)) * 255):02x}" for x in c)


def foliage(v) -> bool:
    """Whether a reading's colour (Lab) is leaves, not plaster."""
    return bool(v[1] < FOLIAGE_A and v[2] > FOLIAGE_B)


# --- the sun ----------------------------------------------------------------


def sun(when_ms: float, lon: float, lat: float) -> tuple[float, float]:
    """The sun's elevation and azimuth (° from true north, clockwise) at a
    time (ms since 1970, UTC): the low-precision solar position (the
    Astronomical Almanac's, good to ~0.01°)."""
    t = datetime.datetime.fromtimestamp(when_ms / 1000, datetime.UTC)
    n = (t - datetime.datetime(2000, 1, 1, 12, tzinfo=datetime.UTC)).total_seconds() / 86400
    mean = math.radians((280.46 + 0.9856474 * n) % 360)
    g = math.radians((357.528 + 0.9856003 * n) % 360)
    ecl = mean + math.radians(1.915) * math.sin(g) + math.radians(0.02) * math.sin(2 * g)
    eps = math.radians(23.439 - 4e-7 * n)
    ra = math.atan2(math.cos(eps) * math.sin(ecl), math.cos(ecl))
    dec = math.asin(math.sin(eps) * math.sin(ecl))
    gmst = (18.697374558 + 24.06570982441908 * n) % 24
    h = math.radians(gmst * 15 + lon) - ra
    la = math.radians(lat)
    el = math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(h))
    az = math.atan2(-math.sin(h), math.tan(dec) * math.cos(la) - math.sin(la) * math.cos(h))
    return math.degrees(el), math.degrees(az) % 360


def sunlit(normal, el: float, az_grid: float) -> bool:
    """Whether a wall with outward `normal` (grid x, y) is in the sun."""
    s = (math.sin(math.radians(az_grid)), math.cos(math.radians(az_grid)))
    return el > SUN_MIN_EL and normal[0] * s[0] + normal[1] * s[1] > SUN_MIN_COS


# --- the decision -----------------------------------------------------------


def agreed(per_seq: list[np.ndarray]) -> np.ndarray | None:
    """The colour (Lab) at least MIN_SEQ drives agree on: the median of
    those within AGREE_AB (a*b*) of all drives' median, or None."""
    if len(per_seq) < MIN_SEQ:
        return None
    centre = np.median(np.array(per_seq), 0)
    near = [v for v in per_seq if np.hypot(*(v[1:] - centre[1:])) < AGREE_AB]
    return np.median(np.array(near), 0) if len(near) >= MIN_SEQ else None


def building_colours(readings: list[dict], root: dict[str, str]) -> dict[str, str]:
    """Per Building: the colour its drives agree on, the sunlit readings
    first (`readings`: one per image and wall, with `oid`, `seq`, `lab`,
    `lit`; `root` the Building of each object)."""
    by: dict[str, dict[bool, dict[str, list]]] = collections.defaultdict(
        lambda: {True: collections.defaultdict(list), False: collections.defaultdict(list)}
    )
    for r in readings:
        oid: str = r["oid"]
        by[root.get(oid, oid)][r["lit"]][r["seq"]].append(r["lab"])
    out = {}
    for building, light in sorted(by.items()):
        lit = [np.median(np.array(v), 0) for v in light[True].values()]
        every = lit + [
            np.median(np.array(v), 0) for s, v in light[False].items() if s not in light[True]
        ]
        colour = agreed(lit)
        if colour is None:
            colour = agreed(every)
        if colour is not None:
            out[building] = hex_of_lab(colour)
    return out


def readings_of(tile: Tile, city: dict, records: list[dict], when: dict[str, float]) -> list[dict]:
    """The cache's readings that count, each with its Lab colour and
    whether its wall was in the sun."""
    normal = {(w["oid"], w["wi"]): w["n"] for w in facades.walls(city)}
    x0, y0, x1, y1 = tile.bounds
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    lon, lat = Transformer.from_crs(tile.epsg, 4326, always_xy=True).transform(cx, cy)
    gamma = facades.grid_convergence(tile.epsg, cx, cy)
    out = []
    for r in records:
        n = normal.get((r["oid"], r["wi"]))
        if r.get("m2", 0) < MIN_M2 or "rgb" not in r or n is None or r["img"] not in when:
            continue
        v = lab(r["rgb"])
        if foliage(v):
            continue
        el, az = sun(when[r["img"]], lon, lat)
        out.append(r | {"lab": v, "lit": sunlit(n, el, az - math.degrees(gamma))})
    return out


def _records(path: Path) -> list[dict]:
    out = []
    for line in path.read_text().splitlines():
        try:
            r = json.loads(line)
        except ValueError:
            continue
        out.extend(w | {"seq": r["seq"], "img": r["img"]} for w in r.get("walls", []))
    return out


def write(path: Path, buildings: dict[str, str]) -> None:
    doc = {"attribution": facades.ATTRIBUTION, "buildings": dict(sorted(buildings.items()))}
    path.write_text(json.dumps(doc, separators=(",", ":"), sort_keys=True))


def run(tile: Tile) -> None:
    out = tile.out("dlm", f"facadecolour_{tile.id}.json")
    path = facades.colour_path(tile)
    images = facades.images_path(tile)
    if not tile.mapillary or not path.exists() or not images.exists():
        if tile.mapillary and tile.raw_absent(out, "no facade colour measurements here"):
            return
        write(out, {})
        return
    city = json.loads(tile.cityjson.read_text())
    when = {i["id"]: i["captured_at"] for i in json.loads(images.read_text())["data"]}
    readings = readings_of(tile, city, _records(path), when)
    root = {r["oid"]: root_of(city, r["oid"]) for r in readings}
    buildings = building_colours(readings, root)
    write(out, buildings)
    lit = sum(r["lit"] for r in readings)
    print(
        f"{tile.id}: {len(buildings)} buildings with a facade colour"
        f" ({len(readings)} readings, {lit} in the sun)"
    )
