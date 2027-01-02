/**
 * A list of floats that grows by threes (positions, normals) without ever
 * being copied whole. A `number[]` holds doubles and, as it grows, leaves
 * every smaller copy of itself to the garbage collector: a station yard's
 * ballast is millions of numbers, and the copies are so large that they
 * stay until the next full collection. Here full pieces stay where they
 * are, and only the last one grows, up to PIECE. DOM-free, THREE-free,
 * pure.
 */

/** Floats a piece: whole triangles of three corners, 144 KiB. */
const PIECE = 9 << 12;
/** What the first piece starts with: most lists are a few quads. */
const FIRST = 9 << 4;

export class FloatRun {
  readonly #full: Float32Array<ArrayBuffer>[] = [];
  #last = new Float32Array(FIRST);
  #used = 0;

  get length(): number {
    return this.#full.length * PIECE + this.#used;
  }

  add(x: number, y: number, z: number): void {
    if (this.#used === this.#last.length) {
      this.#grow();
    }
    const at = this.#used;
    this.#last[at] = x;
    this.#last[at + 1] = y;
    this.#last[at + 2] = z;
    this.#used = at + 3;
  }

  at(i: number): number {
    const piece = Math.floor(i / PIECE);
    return (this.#full[piece] ?? this.#last)[i - piece * PIECE];
  }

  /** The floats in order, in runs of whole triples; not to be written. */
  pieces(): Float32Array[] {
    return [...this.#full, this.#last.subarray(0, this.#used)];
  }

  /** Takes the floats from `from` on (a multiple of three) out of the list. */
  cut(from: number): FloatRun {
    const tail = new FloatRun();
    for (let i = from; i < this.length; i += 3) {
      tail.add(this.at(i), this.at(i + 1), this.at(i + 2));
    }
    const kept = Math.floor(from / PIECE);
    this.#last = this.#full[kept] ?? this.#last;
    this.#full.length = Math.min(this.#full.length, kept);
    this.#used = from - kept * PIECE;
    return tail;
  }

  #grow(): void {
    if (this.#used === PIECE) {
      this.#full.push(this.#last);
      this.#last = new Float32Array(PIECE);
      this.#used = 0;
      return;
    }
    const wider = new Float32Array(Math.min(PIECE, this.#used * 4));
    wider.set(this.#last);
    this.#last = wider;
  }
}
