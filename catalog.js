// COCO categories give conservative packing suggestions, never measurements.
export function suggestion(category) {
  if ([39, 40, 41, 45, 75].includes(category))
    return {
      pad: 2,
      rotation: 2,
      fragile: true,
      stack: false,
      note: "請確認材質。若為玻璃或陶瓷，建議使用氣泡紙與隔板；液體另加防漏袋。",
    };
  if ([63, 64, 65, 66, 67, 70, 74, 78].includes(category))
    return {
      pad: 1,
      rotation: 2,
      fragile: false,
      stack: false,
      note: "建議防震包裝，視商品需要加防靜電袋。",
    };
  if (category === 73)
    return {
      pad: 0,
      rotation: 1,
      fragile: false,
      stack: true,
      note: "建議平放、防潮並加護角。",
    };
  if (category === 43 || category === 76)
    return {
      pad: 1,
      rotation: 1,
      fragile: false,
      stack: false,
      note: "請固定刃部並使用防穿刺護套。",
    };
  return {
    pad: 0,
    rotation: 2,
    fragile: false,
    stack: false,
    note: "請依商品材質確認緩衝、方向與堆疊限制。",
  };
}

export function groupFrame(detections) {
  const groups = new Map();
  for (const { category, name, score } of detections) {
    if (!groups.has(category))
      groups.set(category, { category, name, qty: 0, score });
    const group = groups.get(category);
    group.qty++;
    group.score = Math.min(group.score, score);
  }
  return [...groups.values()].sort((a, b) => a.category - b.category);
}
