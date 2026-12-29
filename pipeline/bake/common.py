"""What every bake shares: the tile, the canonical raw layout, reading vector
layers without geopandas, and the GeoJSON the viewer reads."""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pyogrio.raw
import rasterio
import shapely
import shapely.ops
from PIL import Image
from pyproj import Transformer
from rasterio.merge import merge
from rasterio.transform import from_bounds, rowcol

OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"

# The Basis-DLM layers (AdV Shape profile) the bakes read: land cover and
# tree rows (landcover, canopy), rails, ballast and bridges (rail). A fetch
# adapter that can pick members of a statewide package takes only these.
DLM_LAYERS = (
    "veg01_f",
    "veg02_f",
    "veg03_f",
    "veg04_l",
    "sie02_f",
    "gew01_f",
    "gew01_l",
    "gew02_f",
    "ver01_f",
    "ver01_l",
    "ver02_l",
    "ver03_f",
    "ver03_l",
    "ver06_f",
    "ver06_l",
    "sie03_p",
)


def dlm_complete(dlm: Path) -> bool:
    """Whether every layer the bakes read is in `dlm` (an interrupted fetch
    may have left some): the fetch, the bakes and `bun run site` agree."""
    return all((dlm / f"{layer}{ext}").exists() for layer in DLM_LAYERS for ext in (".shp", ".dbf"))


DLM_MEMBERS = rf"(^|/)({'|'.join(DLM_LAYERS)})\.(shp|shx|dbf|prj|cpg)$"


@dataclass(frozen=True)
class Products:
    """What the site's provider publishes openly (sites/providers.ts)."""

    dom: bool
    dop: str | None  # "rgbi", "rgb" or None
    dlm: bool
    lsc: bool = False  # the adapter fetches a laser scan (opt-in: `--lsc`)


@dataclass(frozen=True)
class TreeCadastre:
    """The site's street-tree register (sites/<id>.ts `treeCadastre`): its
    entry in cadastre.py and its licence's credit line."""

    id: str
    credit: str


@dataclass(frozen=True)
class Tile:
    """One site tile: its id (the file-name key), extent and CRS, and where
    its inputs and outputs live. `raw` is the provider's raw folder, shared
    by every site of that provider (tile ids are coordinates, so they never
    collide): `<raw>/{dom1,dop}/<tile>.tif`, `<raw>/dlm/*.shp` (AdV Shape
    profile). `data` is the site's folder, `data/<site>/`. `osm` is the
    site's OpenStreetMap extract, `credit` the provider's credit line (the
    licence terms of its products, sites/providers.ts)."""

    id: str
    bounds: tuple[float, float, float, float]
    epsg: int
    raw: Path
    data: Path
    osm: Path | None = None
    products: Products = Products(dom=True, dop="rgbi", dlm=True)
    credit: str = ""
    tree_cadastre: TreeCadastre | None = None
    # the site's traffic-count source (traffic_sources.py), or None
    traffic: str | None = None
    # whether the site measures Mapillary's panoramas: the facade readings
    # and shopfronts (facades.py, shopfronts.py)
    mapillary: bool = False
    # whether it also adds Mapillary's lamps and bins (mapillary.py)
    mapillary_objects: bool = False

    @property
    def size(self) -> tuple[float, float]:
        xmin, ymin, xmax, ymax = self.bounds
        return xmax - xmin, ymax - ymin

    def transform(self, px: int):
        """The affine transform of a px × px raster over the tile."""
        return from_bounds(*self.bounds, px, px)

    def raw_raster(self, product: str) -> Path:
        return self.raw / product / f"{self.id}.tif"

    @property
    def dlm(self) -> Path:
        return self.raw / "dlm"

    @property
    def dgm(self) -> Path:
        return self.data / "dgm" / f"dgm1_{self.id}_tiff" / f"dgm1_{self.id}.tif"

    @property
    def cityjson(self) -> Path:
        return self.data / "cityjson" / f"lod2_{self.id}.city.json"

    def out(self, folder: str, name: str) -> Path:
        path = self.data / folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    def work(self, name: str) -> Path:
        """A file one step hands a later one that the build never reads (the
        lamps before their heights), beside the raw data: a file under
        `data/` has one step that writes it."""
        path = self.raw / "work" / self.data.name / name
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    def raw_absent(self, out: Path, what: str) -> bool:
        """A raw input its provider publishes is not on this machine, and the
        step's file is committed: the file stays, as with a missing Basis-DLM
        (`has_dlm`) — a bake on a partial `data/_raw` empties nothing. False
        where the tile has no file yet: the step then writes its empty one,
        for every tile carries the same files."""
        if not out.exists():
            return False
        print(f"{self.id}: {what} — leaving {out.name} as it is")
        return True

    def has_dlm(self, what: str) -> bool:
        """Whether the Basis-DLM is there; if not, say what is skipped. A step
        without it leaves its committed files alone rather than emptying them."""
        if not self.products.dlm:
            print(f"{self.id}: the provider publishes no Basis-DLM — skipping {what}")
            return False
        if not dlm_complete(self.dlm):
            print(f"{self.id}: no complete Basis-DLM under {self.dlm} — skipping {what}")
            return False
        return True

    @property
    def landcover_credit(self) -> str:
        """The credit of what the class raster is drawn from: the provider's
        Basis-DLM, or without one OpenStreetMap."""
        return self.credit if self.products.dlm else OSM_ATTRIBUTION

    def classes(self, tile_id: str | None = None) -> np.ndarray | None:
        """The committed class raster (lib/city/landcover.ts ids, row 0 =
        north) of this tile or of `tile_id` beside it; None when it is not
        baked yet. Read with `value_at` / `pixel_of`."""
        path = self.data / "dlm" / f"landcover_{tile_id or self.id}.png"
        return np.asarray(Image.open(path).convert("L")) if path.exists() else None

    def features(
        self, kind: str, near: tuple[float, float, float, float] | None = None
    ) -> list[dict]:
        """The features of the `<kind>_<tile>.geojson` an earlier step wrote:
        this tile's, or with `near` (an extent) those of every tile of the
        site that reaches into it (`SITE`: all), in the tiles' order. None
        where a file is not baked."""
        ids = [] if near is None else [t for t, b in self.neighbours() if overlaps(b, near)]
        if self.id not in ids:
            ids.append(self.id)
        found: list[dict] = []
        for tid in ids:
            path = self.data / "dlm" / f"{kind}_{tid}.geojson"
            if path.exists():
                found += json.loads(path.read_text()).get("features", [])
        return found

    def neighbours(self) -> list[tuple[str, tuple[float, float, float, float]]]:
        """Every committed tile of the site (its DGM on disk), this one
        included, as (id, bounds): what a seam-aware step reads beyond its
        edge."""
        found = []
        for tif in sorted((self.data / "dgm").glob("dgm1_*_tiff/dgm1_*.tif")):
            tid = tif.stem.removeprefix("dgm1_")
            # the extent its name gives (a 2 km tile's raster is exactly
            # that); only a file of another scheme is opened to ask
            bounds = named_extent(tid)
            if bounds is None:
                with rasterio.open(tif) as ds:
                    b = ds.bounds
                bounds = (b.left, b.bottom, b.right, b.top)
            found.append((tid, bounds))
        return found

    def osm_extract(self) -> Path | None:
        return self.osm if self.osm is not None and self.osm.exists() else None


# a tile id as the downloads name it (lib/city/site.ts `tileIdOf`):
# `<zone><easting km>_<northing km>_<edge km>_<land>`, e.g. 33412_5656_2_sn
TILE_ID = re.compile(r"(\d{2})(\d+)_(\d+)_(\d+)_[a-z]+")


def named_extent(tile_id: str) -> tuple[float, float, float, float] | None:
    """The extent a tile id names, read from the name alone (nothing is
    opened); None for an id of another scheme."""
    m = TILE_ID.fullmatch(tile_id)
    if m is None:
        return None
    e, n, km = (float(g) * 1000 for g in m.groups()[1:])
    return e, n, e + km, n + km


def owns(bounds: tuple[float, float, float, float], x: float, y: float) -> bool:
    """Whether a tile owns the point: west and south edges in, east and north
    out, so a point on a seam belongs to exactly one tile (the viewer's
    `ownsPoint`, lib/city/tileset.ts)."""
    xmin, ymin, xmax, ymax = bounds
    return xmin <= x < xmax and ymin <= y < ymax


# The extent every tile reaches into (`Tile.features`: the whole site).
SITE = (-math.inf, -math.inf, math.inf, math.inf)


def site_extent(tiles) -> tuple[float, float, float, float]:
    """The extent the tiles cover together."""
    b = [t.bounds for t in tiles]
    return (min(x[0] for x in b), min(x[1] for x in b), max(x[2] for x in b), max(x[3] for x in b))


def overlaps(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> bool:
    """Whether two extents overlap (touching edges do not)."""
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def pixel_of(
    shape: tuple[int, ...], bounds: tuple[float, float, float, float], x: float, y: float
) -> tuple[int, int] | None:
    """The (row, column) of a raster of `shape` laid over `bounds` (row 0 =
    north) under a point; None off it (the half-open extent of `owns`)."""
    if not owns(bounds, x, y):
        return None
    xmin, ymin, xmax, ymax = bounds
    h, w = shape[0], shape[1]
    c = min(int((x - xmin) / (xmax - xmin) * w), w - 1)
    r = min(int((ymax - y) / (ymax - ymin) * h), h - 1)
    return r, c


def value_at(
    raster: np.ndarray, bounds: tuple[float, float, float, float], x: float, y: float
) -> int | None:
    """The raster's value under a point (see `pixel_of`); None off it."""
    at = pixel_of(raster.shape, bounds, x, y)
    return None if at is None else int(raster[at])


def save_grey_png(path: Path, raster: np.ndarray) -> None:
    """A single-band 8-bit PNG, as the viewer inflates it byte-exact
    (lib/city/png-raster.ts). The array must already be 2-D uint8: Pillow
    drops the `mode=` override in 13, and a wider dtype must fail here, not
    be reinterpreted."""
    if raster.dtype != np.uint8 or raster.ndim != 2:
        raise TypeError(f"{path.name}: want a 2-D uint8 raster, got {raster.dtype} {raster.shape}")
    Image.fromarray(np.ascontiguousarray(raster)).save(path, optimize=True)


def read_layer(
    path: Path,
    bbox: tuple[float, float, float, float],
    where: str | None = None,
    columns: list[str] | None = None,
    layer: str | None = None,
) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """Features intersecting `bbox` (not clipped) as shapely geometries plus
    their attribute columns. Missing file → nothing."""
    if not path.exists():
        return np.array([], dtype=object), {}
    # An attribute filter only sees the columns that are read: with a
    # `where`, read them all unless the caller names some.
    wanted = columns if columns is not None else (None if where else [])
    meta, _, wkb, fields = pyogrio.raw.read(
        path, layer=layer, bbox=bbox, where=where, columns=wanted
    )
    geoms = shapely.from_wkb(wkb) if wkb is not None else np.array([], dtype=object)
    return geoms, dict(zip(meta["fields"], fields, strict=True))


# A line under a Basis-DLM tunnel for longer than this is cut out; a shorter
# overlap is a surface line crossing one (m).
TUNNEL_OVERLAP_M = 15.0
# The Basis-DLM draws a tunnel on its rail's or road's own axis: only a line
# this close to one runs through it. A wider reach took the surface tracks
# of Munich's Hauptbahnhof, which run straight over the S-Bahn trunk line (m).
TUNNEL_HALF_M = 2.0


def dlm_tunnels(tile: Tile) -> shapely.Geometry | None:
    """Where rails and roads run underground: the Basis-DLM's tunnels
    (`ver06` BWF 1870, "Tunnel, Unterführung"), as one area. Nothing on the
    line itself says it is underground: subways and S-Bahn trunk lines are
    in the rail layer (Munich's Marienplatz, Leipzig's City-Tunnel), road
    tunnels in the road axes (Dresden's Bramschstraße, Meißen's
    Schottenbergtunnel). An "Unterführung" is covered as well — by fill, a
    building or a track field (Munich's Paul-Heyse-Unterführung): none of
    the Basis-DLM's tunnels in the six sites that have one lies under a drawn
    bridge deck (2026-10-20)."""
    areas = []
    for layer in ("ver06_l", "ver06_f"):
        path = tile.dlm / f"{layer}.shp"
        if path.exists():
            geoms, _ = read_layer(path, tile.bounds, where="BWF='1870'")
            areas += [g.buffer(TUNNEL_HALF_M) for g in geoms if g is not None]
    return shapely.union_all(areas) if areas else None


def above_ground(line: shapely.Geometry, under: shapely.Geometry | None) -> list:
    """The parts of a line not in a tunnel. Only a long overlap is cut: a
    surface line that crosses over a tunnel keeps its crossing."""
    if under is None or not line.intersects(under):
        return [line]
    inside = [p for p in shapely.get_parts(line.intersection(under)) if p.length > TUNNEL_OVERLAP_M]
    if not inside:
        return [line]
    cut = line.difference(shapely.union_all([p.buffer(0.05) for p in inside]))
    return [p for p in shapely.get_parts(cut) if p.length > 1.0]


def column(fields: dict[str, np.ndarray], name: str, geoms: np.ndarray) -> list:
    """One attribute column, or Nones when the layer has no such field —
    never shorter than the geometries it is zipped with."""
    values = fields.get(name)
    return list(values) if values is not None else [None] * len(geoms)


def crs_member(epsg: int) -> dict:
    return {"type": "name", "properties": {"name": f"urn:ogc:def:crs:EPSG::{epsg}"}}


def round_coords(coords, digits: int = 2):
    """Nested coordinate lists rounded (the committed files keep centimetres)."""
    if coords and isinstance(coords[0], (int, float)):
        return [round(float(c), digits) for c in coords[:2]]
    return [round_coords(c, digits) for c in coords]


def feature(geometry: dict, properties: dict | None = None) -> dict:
    return {"type": "Feature", "properties": properties or {}, "geometry": geometry}


def table_json(table: dict, key: str, rows: list[list]) -> str:
    """`table` with its `rows` under `key`, one row per line (diffable,
    still plain JSON)."""
    head = json.dumps(table, indent=2)[:-2]
    body = ",\n".join(f"    {json.dumps(r)}" for r in rows)
    listed = f"[\n{body}\n  ]" if rows else "[]"
    return f'{head},\n  "{key}": {listed}\n}}\n'


def dgm_paths(tile: Tile, bounds: tuple[float, float, float, float]) -> list[Path]:
    """The site's committed DGM1 files that may cover `bounds`: those whose
    name places them there (one of another naming scheme is kept, for
    `mosaic` to open and see). A step reads, and is re-baked for, those
    alone — not every DGM of the site."""
    return [
        path
        for path in sorted((tile.data / "dgm").glob("dgm1_*_tiff/dgm1_*.tif"))
        if (named := named_extent(path.stem.removeprefix("dgm1_"))) is None
        or overlaps(named, bounds)
    ]


def dom_paths(tile: Tile, bounds: tuple[float, float, float, float]) -> list[Path]:
    """The DOM1 files on this machine that may cover `bounds`, by their
    names as `dgm_paths`: a deck's ground opens its tile's neighbours, not
    every surface model of the site."""
    return [
        path
        for path in sorted((tile.raw / "dom1").glob("*.tif"))
        if (named := named_extent(path.stem)) is None or overlaps(named, bounds)
    ]


NODATA = -9999.0  # a mosaic's cells no raster covers, before they read NaN


def mosaic(paths: list[Path], bounds: tuple[float, float, float, float]):
    """The rasters that overlap `bounds`, merged on their 1 m grid (NaN where
    none has data), with the mosaic's transform. None when none overlaps."""
    xmin, ymin, xmax, ymax = bounds
    sources = []
    for path in paths:
        src = rasterio.open(path)
        b = src.bounds
        if b.left < xmax and b.right > xmin and b.bottom < ymax and b.top > ymin:
            sources.append(src)
        else:
            src.close()
    if not sources:
        return None, None
    try:
        arr, transform = merge(sources, bounds=bounds, nodata=NODATA)
    finally:
        for src in sources:
            src.close()
    out = arr[0].astype(np.float64)
    out[out <= NODATA + 1] = np.nan
    return out, transform


def write_geojson(
    path: Path, features: list[dict], epsg: int, attribution: str | None = None
) -> None:
    """A FeatureCollection in the projected CRS (the viewer never reprojects),
    with the named-CRS member and, for OSM-derived data, the credit."""
    doc: dict = {"type": "FeatureCollection"}
    if attribution:
        doc["attribution"] = attribution
    doc["crs"] = crs_member(epsg)
    doc["features"] = features
    path.write_text(json.dumps(doc))


def write_atomic(path: Path, text: str) -> None:
    """`text` into `path` through a `.part` file beside it: a run killed
    mid-write leaves no truncated file by that name, which every later run
    would take for a whole one (the fetch's caches)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_text(text)
    part.replace(path)


def wikidata_items(tile: Tile, kind: str) -> list[dict]:
    """The items a fetch cached for the tile in `<raw>/wikidata/<kind>_<tile>.json`
    (listed under `kind`), each with its position in the tile's CRS as `x`,
    `y`; none before a fetch. A cache that is not JSON is deleted and named."""
    path = tile.raw / "wikidata" / f"{kind}_{tile.id}.json"
    if not path.exists():
        return []
    try:
        doc = json.loads(path.read_text())
    except ValueError as err:
        path.unlink()
        raise OSError(f"{path}: not JSON — deleted; run bun run fetch again") from err
    to_tile = Transformer.from_crs(4326, tile.epsg, always_xy=True)
    out = []
    for item in doc[kind]:
        x, y = to_tile.transform(item["lon"], item["lat"])
        out.append({**item, "x": x, "y": y})
    return out


def geometry_json(geom: shapely.Geometry, digits: int = 2) -> dict:
    mapped = shapely.geometry.mapping(geom)
    return {"type": mapped["type"], "coordinates": round_coords(mapped["coordinates"], digits)}


# --- per-sample decisions along a line (ADR 0030) ------------------------------
#
# A property of a line feature that the ground under it decides (a tram
# track's bed, …) is read per sample and smoothed along the line — never
# decided once for the whole line (one bed per kilometre of track sent a
# street track to ballast for the square under a third of it), never left
# raw (a sawtooth of one-sample pieces).


def smooth_labels(raw: list[str | None], half: int, order: tuple[str, ...]) -> list[str]:
    """The majority label within `half` samples either side of each (ties
    in `order`), ignoring None (no sample there); every label is in
    `order`."""
    out = []
    for i in range(len(raw)):
        near = [b for b in raw[max(0, i - half) : i + half + 1] if b is not None]
        if not near:
            near = [b for b in raw if b is not None]
        out.append(max(order, key=lambda b: (near.count(b), -order.index(b))))
    return out


def absorb_short(labels: list[str], min_run: int) -> list[str]:
    """Runs shorter than `min_run` samples take the label of the longer
    neighbouring run, shortest first, until none is left (or one run)."""
    labels = list(labels)
    while True:
        runs = []
        i = 0
        while i < len(labels):
            j = i
            while j + 1 < len(labels) and labels[j + 1] == labels[i]:
                j += 1
            runs.append((i, j))
            i = j + 1
        short = [r for r in runs if r[1] - r[0] + 1 < min_run]
        if len(runs) == 1 or not short:
            return labels
        k = runs.index(min(short, key=lambda r: r[1] - r[0]))
        prev = runs[k - 1] if k > 0 else None
        nxt = runs[k + 1] if k + 1 < len(runs) else None
        side = max((r for r in (prev, nxt) if r is not None), key=lambda r: r[1] - r[0])
        label = labels[side[0]]
        i0, i1 = runs[k]
        for m in range(i0, i1 + 1):
            labels[m] = label


def label_line(
    line: shapely.LineString,
    sample,
    *,
    step: float,
    window: float,
    min_run: float,
    order: tuple[str, ...],
) -> list[tuple[shapely.LineString, str | None]]:
    """The line cut where its label changes: [(piece, label)]. `sample(x, y)`
    labels one point (None off the data); the labels are read every `step`
    m, a majority over `window` m, no run shorter than `min_run` m, and the
    cut falls halfway between two samples. All None: the whole line, None."""
    n = max(int(line.length / step), 1)
    raw = [sample(*line.interpolate(i / n, normalized=True).coords[0]) for i in range(n + 1)]
    if all(b is None for b in raw):
        return [(line, None)]
    labels = smooth_labels(raw, max(int(window / step / 2), 1), order)
    labels = absorb_short(labels, max(int(min_run / step), 1))
    out = []
    i = 0
    while i < len(labels):
        j = i
        while j + 1 < len(labels) and labels[j + 1] == labels[i]:
            j += 1
        a = 0.0 if i == 0 else (i - 0.5) / n
        b = 1.0 if j == len(labels) - 1 else (j + 0.5) / n
        piece = shapely.ops.substring(line, a, b, normalized=True)
        if piece.geom_type == "LineString" and piece.length > 0:
            out.append((piece, labels[i]))
        i = j + 1
    return out


class Sampler:
    """`dataset.sample(xy)` from its bands read once: rasterio reads a 1×1
    window per point, which for a step's hundred thousand points costs more
    than the step. Same rows and columns (`rowcol`, floor), same values, the
    same fill (the nodata value, else 0) for a point off the raster."""

    def __init__(self, dataset) -> None:
        self.transform = dataset.transform
        self.bands = dataset.read()
        self.fill = np.full(dataset.count, dataset.nodata or 0, dtype=dataset.dtypes[0])

    def sample(self, xy):
        xy = list(xy)
        if not xy:
            return
        rows, cols = rowcol(self.transform, *zip(*xy, strict=True))
        _, h, w = self.bands.shape
        for r, c in zip(rows, cols, strict=True):
            yield self.bands[:, r, c] if 0 <= r < h and 0 <= c < w else self.fill
