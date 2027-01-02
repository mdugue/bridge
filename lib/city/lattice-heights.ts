/**
 * Heights remembered by lattice point, for a mesh that asks the same
 * corners again and again (a draped yard's: rail-layer.ts). One open-
 * addressed table in typed arrays: a `Map` keyed by a packed pair past
 * 2³¹ puts a number object on the heap for every key and every height.
 * DOM-free, THREE-free, pure.
 */

/** No entry; a stored NaN is a point without ground. */
const EMPTY = Infinity;

export class LatticeHeights {
  #count = 0;
  #x = new Int32Array(1024);
  #z = new Int32Array(1024);
  #y = new Float64Array(1024).fill(EMPTY);

  /** The height at lattice point (x, z), null where there is no ground,
   *  undefined where none was set. */
  get(x: number, z: number): number | null | undefined {
    const y = this.#y[this.#slotOf(x, z)];
    if (y === EMPTY) {
      return undefined;
    }
    return Number.isNaN(y) ? null : y;
  }

  set(x: number, z: number, height: number | null): void {
    let slot = this.#slotOf(x, z);
    if (this.#y[slot] === EMPTY) {
      this.#count += 1;
      if (this.#count * 2 > this.#y.length) {
        this.#grow();
        slot = this.#slotOf(x, z);
      }
      this.#x[slot] = x;
      this.#z[slot] = z;
    }
    this.#y[slot] = height ?? Number.NaN;
  }

  /** The point's slot, or the free one it would take. */
  #slotOf(x: number, z: number): number {
    const last = this.#y.length - 1;
    const h = Math.imul(x, 0x9e_37_79_b1) ^ Math.imul(z, 0x85_eb_ca_6b);
    let slot = (h ^ (h >>> 15)) & last;
    while (
      this.#y[slot] !== EMPTY &&
      (this.#x[slot] !== x || this.#z[slot] !== z)
    ) {
      slot = (slot + 1) & last;
    }
    return slot;
  }

  #grow(): void {
    const [x, z, y] = [this.#x, this.#z, this.#y];
    this.#x = new Int32Array(2 * x.length);
    this.#z = new Int32Array(2 * z.length);
    this.#y = new Float64Array(2 * y.length).fill(EMPTY);
    for (let i = 0; i < y.length; i += 1) {
      if (y[i] !== EMPTY) {
        const slot = this.#slotOf(x[i], z[i]);
        this.#x[slot] = x[i];
        this.#z[slot] = z[i];
        this.#y[slot] = y[i];
      }
    }
  }
}
