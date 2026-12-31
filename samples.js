export const samples = [
  ["精裝書籍", [25, 18, 4], 800, 0, false, true, 1],
  ["玻璃香水", [10, 6, 15], 500, 2, true, false, 2],
  ["無線耳機", [15, 10, 8], 250, 1, false, true, 6],
  ["純棉上衣", [25, 20, 5], 300, 0, false, true, 1],
  ["陶瓷馬克杯", [12, 10, 12], 400, 2, true, false, 2],
].map(([name, size, weight, pad, fragile, stack, rotation]) => ({
  name,
  size,
  weight,
  pad,
  fragile,
  stack,
  rotation,
  qty: 1,
}));
