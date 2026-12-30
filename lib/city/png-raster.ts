/**
 * A minimal PNG decoder for the single-channel DATA rasters (land-cover class
 * ids, NDVI): 8-bit greyscale, non-interlaced — exactly what the bakes write.
 *
 * Why not the browser's decoder: an <img> or ImageBitmap is decoded as a
 * picture. WebKit colour-manages untagged greyscale on the way (and may
 * dither the result), and not every engine honours
 * `colorSpaceConversion: "none"`. For a colour that is invisible; for a class
 * raster it rewrites ids — on iPhones the ground came out speckled with
 * neighbouring classes' colours. Inflating the bytes ourselves hands the GPU
 * exactly what the bake wrote, on every browser. No THREE, no DOM (the inflate
 * is `DecompressionStream`, in browsers and Bun alike).
 *
 * A raster of several channels may come as planes (`PLANES_CHUNK`,
 * scripts/pack-raster.ts): it packs smaller so, and is interleaved again row
 * by row as it is unfiltered.
 */

/** The private PNG chunk (one byte: how many) that says the picture is that
 *  many planes one below the other: a raster's channels, taken apart. */
export const PLANES_CHUNK = "plNe";

export interface GreyRaster {
  /** row-major, row 0 = the PNG's first (northern) row */
  data: Uint8Array;
  height: number;
  width: number;
}

/** The eight bytes a PNG begins with. */
export const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function readU32(b: Uint8Array, at: number): number {
  return (
    ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0
  );
}

function chunkType(b: Uint8Array, at: number): string {
  return String.fromCodePoint(b[at], b[at + 1], b[at + 2], b[at + 3]);
}

interface PngParts {
  height: number;
  idat: Uint8Array<ArrayBuffer>;
  planes: number;
  width: number;
}

/** Walks the chunks: IHDR (validated) and the concatenated IDAT stream. */
function readParts(png: Uint8Array): PngParts {
  if (!SIGNATURE.every((v, i) => png[i] === v)) {
    throw new Error("not a PNG");
  }
  let width = 0;
  let height = 0;
  let planes = 1;
  const idat: Uint8Array[] = [];
  let at = 8;
  while (at + 8 <= png.length) {
    const length = readU32(png, at);
    const type = chunkType(png, at + 4);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = readU32(body, 0);
      height = readU32(body, 4);
      const header = body.subarray(8, 13);
      const depth = header[0];
      const colour = header[1];
      const interlace = header[4];
      if (depth !== 8 || colour !== 0 || interlace !== 0) {
        throw new Error(
          `unsupported PNG (depth ${depth}, colour ${colour}, interlace ${interlace})`
        );
      }
    } else if (type === PLANES_CHUNK) {
      [planes] = body;
    } else if (type === "IDAT") {
      idat.push(body);
    } else if (type === "IEND") {
      break;
    }
    at += 12 + length;
  }
  if (width === 0 || height === 0 || idat.length === 0) {
    throw new Error("PNG without IHDR/IDAT");
  }
  if (planes === 0 || height % planes !== 0) {
    throw new Error(`a PNG ${height} px high is not ${planes} planes`);
  }
  const total = idat.reduce((n, part) => n + part.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const part of idat) {
    joined.set(part, offset);
    offset += part.length;
  }
  return { width, height, idat: joined, planes };
}

/** The inflated stream, chunk by chunk (never the whole of it at once). */
function inflateChunks(
  zlib: Uint8Array<ArrayBuffer>
): ReadableStreamDefaultReader<Uint8Array> {
  return new Blob([zlib])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
}

/**
 * Reverses one scanline's filter into `out` (one byte per pixel, so the
 * "left" neighbour is the previous byte). `prev` is the reconstructed row
 * above; for the first row it is a zero row. Branch-light on purpose: a
 * 4096² class raster is 16 M bytes, mostly Paeth-filtered.
 */
function unfilterRow(
  filter: number,
  line: Uint8Array,
  prev: Uint8Array,
  out: Uint8Array
): void {
  const n = line.length;
  switch (filter) {
    case 0: {
      out.set(line);
      return;
    }
    case 1: {
      let left = 0;
      for (let i = 0; i < n; i += 1) {
        left = (line[i] + left) & 255;
        out[i] = left;
      }
      return;
    }
    case 2: {
      for (let i = 0; i < n; i += 1) {
        out[i] = (line[i] + prev[i]) & 255;
      }
      return;
    }
    case 3: {
      let left = 0;
      for (let i = 0; i < n; i += 1) {
        left = (line[i] + ((left + prev[i]) >> 1)) & 255;
        out[i] = left;
      }
      return;
    }
    case 4: {
      let left = 0;
      let upLeft = 0;
      for (let i = 0; i < n; i += 1) {
        const up = prev[i];
        const p = left + up - upLeft;
        const pa = p > left ? p - left : left - p;
        const pb = p > up ? p - up : up - p;
        const pc = p > upLeft ? p - upLeft : upLeft - p;
        let pred = upLeft;
        if (pa <= pb && pa <= pc) {
          pred = left;
        } else if (pb <= pc) {
          pred = up;
        }
        left = (line[i] + pred) & 255;
        out[i] = left;
        upLeft = up;
      }
      return;
    }
    default: {
      throw new Error(`bad PNG filter ${filter}`);
    }
  }
}

/** Rows unfiltered between yields: ~5 ms of work for a 4096-wide raster. */
const ROWS_PER_SLICE = 256;

const yieldToFrame = async () =>
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/** Sets a plane's row into its channel of the interleaved raster, from
 *  byte `at` on. */
function interleaveRow(
  row: Uint8Array,
  data: Uint8Array,
  at: number,
  planes: number
): void {
  const n = row.length;
  for (let i = 0; i < n; i += 1) {
    data[at + i * planes] = row[i];
  }
}

/**
 * Decodes an 8-bit greyscale PNG to its exact bytes, planes interleaved (as
 * wide as all of them side by side). Throws on anything else.
 * The inflate runs in the browser's stream machinery and is unfiltered row
 * by row as it arrives, so the inflated stream is never held whole; the
 * work is sliced (yielding every few hundred rows) so a 4096² raster —
 * ~80 ms of work — never stalls a frame while a tile streams in.
 */
export async function decodeGreyPng(png: Uint8Array): Promise<GreyRaster> {
  const { width, height, idat, planes } = readParts(png);
  const size = { width: width * planes, height: height / planes };
  const stride = width + 1;
  const data = new Uint8Array(width * height);
  // A plane's row and the one above it, apart from the raster they are
  // interleaved into; above the first row the filters read zeros.
  let plain = new Uint8Array(width);
  let above = new Uint8Array(width);
  const row = new Uint8Array(stride);
  let filled = 0;
  let y = 0;
  const reader = inflateChunks(idat);
  while (y < height) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    let at = 0;
    while (at < value.length && y < height) {
      const take = Math.min(stride - filled, value.length - at);
      row.set(value.subarray(at, at + take), filled);
      filled += take;
      at += take;
      if (filled < stride) {
        break;
      }
      const out =
        planes > 1 ? plain : data.subarray(y * width, (y + 1) * width);
      unfilterRow(row[0], row.subarray(1), above, out);
      if (planes > 1) {
        const plane = Math.floor(y / size.height);
        const at0 = (y % size.height) * size.width + plane;
        interleaveRow(out, data, at0, planes);
        plain = above;
      }
      above = out;
      filled = 0;
      y += 1;
      if (y % ROWS_PER_SLICE === 0) {
        await yieldToFrame();
      }
    }
  }
  if (y < height) {
    throw new Error("truncated PNG data");
  }
  await reader.cancel();
  return { ...size, data };
}
