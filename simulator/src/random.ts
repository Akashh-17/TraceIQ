// Seeded random numbers.
//
// Math.random() gives different numbers every run. A seeded generator gives the SAME
// sequence for the same seed, so the same command always produces the same dataset —
// a demo can be rebuilt exactly, and tests can check exact results.
// Algorithm: mulberry32, a small, fast, well-known 32-bit generator.

export function createRandom(seed: number) {
  let state = seed >>> 0;

  // A number in [0, 1), like Math.random().
  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,

    // A whole number between min and max, both included.
    int(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1));
    },

    // A decimal number between min and max.
    float(min: number, max: number): number {
      return min + next() * (max - min);
    },

    // True with the given probability, e.g. chance(0.05) is true 5% of the time.
    chance(probability: number): boolean {
      return next() < probability;
    },

    pick<T>(list: readonly T[]): T {
      return list[Math.floor(next() * list.length)]!;
    },

    // Picks an item where items with a bigger weight come up more often.
    weighted<T extends { weight: number }>(items: readonly T[]): T {
      const total = items.reduce((sum, item) => sum + item.weight, 0);
      let roll = next() * total;
      for (const item of items) {
        roll -= item.weight;
        if (roll < 0) return item;
      }
      return items[items.length - 1]!;
    },

    // A bell-curve number around `mean` (Box–Muller transform). Used for things like
    // start times: most people arrive near 9:00, a few much earlier or later.
    normal(mean: number, standardDeviation: number): number {
      const u = 1 - next(); // avoid log(0)
      const v = next();
      return mean + standardDeviation * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
  };
}

export type Random = ReturnType<typeof createRandom>;
