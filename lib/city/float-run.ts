/**
 * A list of floats that grows by threes (positions, normals) without ever
 * being copied. A `number[]` holds doubles and, as it grows, leaves every
 * smaller copy of itself to the garbage collector: a station yard's
 * ballast is millions of numbers, and the copies are so large that they
 * stay until the next full collection. Here a full piece stays where it is
 * and the next one is begun. DOM-free, THREE-free, pure.
 */

/** Floats a piece: whole triangles of three corners, 9 KiB. */
const PIECE = 9 << 8;

export class FloatRun {
  #pieces: Float32Array<ArrayBuffer>[] = [];
  #last = new Float32Array(0);
  /** how much of the last piece is filled */
  #used = PIECE;

  get length(): number {
    return (this.#pieces.length - 1) * PIECE + this.#used;
  }

  add(x: number, y: number, z: number): void {
    if (this.#used === PIECE) {
      this.#last = new Float32Array(PIECE);
      this.#pieces.push(this.#last);
      this.#used = 0;
    }
    const at = this.#used;
    this.#last[at] = x;
    this.#last[at + 1] = y;
    this.#last[at + 2] = z;
    this.#used = at + 3;
  }

  at(i: number): number {
    const piece = Math.floor(i / PIECE);
    return this.#pieces[piece][i - piece * PIECE];
  }

  /**
   * Empties the run: its floats in order, in pieces of whole triples. A
   * piece is let go as soon as the next is asked for, so a copy of the run
   * never stands beside all of it.
   * @yields {Float32Array} the next piece, the caller's to keep
   */
  *drained(): Generator<Float32Array, void, void> {
    const pieces = this.#pieces.reverse();
    const used = this.#used;
    this.#pieces = [];
    this.#last = new Float32Array(0);
    this.#used = PIECE;
    for (let p = pieces.pop(); p; p = pieces.pop()) {
      yield pieces.length === 0 ? p.subarray(0, used) : p;
    }
  }
}
