// Shared synthetic inputs. Always draw the first-item offset even for the
// empty-carton comparison, so changing the benchmark never changes the orders.
export function* mixedOrders() {
  let seed = 240773;
  const int = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 4294967296);
  };
  for (let n = 0; n < 1000; n++) {
    const rows = Array.from({ length: 5 + int(6) }, () => ({
      size: [6 + int(15), 4 + int(11), 3 + int(11)],
      qty: 1, pad: int(2), weight: 100 + int(901),
      fragile: int(5) === 0, stack: int(5) !== 0, rotation: [1, 2, 6][int(3)],
    }));
    const s = rows[0].size.map((v) => v + 2 * rows[0].pad);
    const p = [int(41 - s[0]), int(31 - s[1]), 0];
    const locks = [{ id: 0, s, p }];
    yield { rows, locks };
  }
}
