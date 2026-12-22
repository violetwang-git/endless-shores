/**
 * 统一城市文字排布与防重叠避让引擎（纯屏幕 2D 确定性几何计算，零 3D 对象分配）
 * - 保证不因重叠而任意删除任何可见城市标签
 * - 密集区域通过微调偏移 + 极细引导线避让，或按统一密度缩放字号/极端拥挤时同步淡出
 */

const CANDIDATE_OFFSETS = [
  { dx: 0, dy: -10, leader: false },
  { dx: 0, dy: -26, leader: true },
  { dx: 22, dy: -18, leader: true },
  { dx: -22, dy: -18, leader: true },
  { dx: 28, dy: 2, leader: true },
  { dx: -28, dy: 2, leader: true },
  { dx: 18, dy: 18, leader: true },
  { dx: -18, dy: 18, leader: true },
  { dx: 0, dy: 22, leader: true },
  { dx: 38, dy: -28, leader: true },
  { dx: -38, dy: -28, leader: true },
  { dx: 38, dy: 16, leader: true },
  { dx: -38, dy: 16, leader: true },
];

function estimateTextWidth(str = '', compact = false) {
  let units = 0;
  for (let i = 0; i < str.length; i++) {
    units += str.charCodeAt(i) > 255 ? 1.0 : 0.58;
  }
  const perEm = compact ? 10.5 : 11.5;
  return Math.ceil(units * perEm + (compact ? 14 : 18));
}

function overlapArea(a, b) {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

/**
 * @param {Array} rawLabels - [{ id, city, order, isSelected, isHovered, isRelated, x, y, baseOpacity }]
 * @param {number} viewportW
 * @param {number} viewportH
 * @returns {{ items: Array, compact: boolean, crowdHidden: boolean }}
 */
export function resolveCityLabelLayout(rawLabels, viewportW, viewportH) {
  if (!rawLabels || rawLabels.length === 0) {
    return { items: [], compact: false, crowdHidden: false };
  }

  const count = rawLabels.length;
  const compact = count >= 14;

  // 检测是否处于极端密集簇（例如远景局部挤入大量城市无法排布时，统一隐藏文字保留光点，绝不随机删减部分城市）
  if (count >= 28) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const lb of rawLabels) {
      if (lb.x < minX) minX = lb.x;
      if (lb.x > maxX) maxX = lb.x;
      if (lb.y < minY) minY = lb.y;
      if (lb.y > maxY) maxY = lb.y;
    }
    const spanArea = Math.max(1, (maxX - minX + 40) * (maxY - minY + 40));
    const avgAreaPerLabel = spanArea / count;
    if (avgAreaPerLabel < 620) {
      return { items: [], compact: true, crowdHidden: true };
    }
  }

  // 按稳定 ID 排序，杜绝旋转过程中优先级跳变引发的闪烁
  const sorted = [...rawLabels].sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    return String(a.id).localeCompare(String(b.id));
  });

  const placedBoxes = [];
  const labelH = compact ? 18 : 20;
  const pad = 3;
  const resultMap = new Map();

  for (const lb of sorted) {
    const orderExtra = lb.order ? 18 : 0;
    const w = estimateTextWidth(lb.city, compact) + orderExtra;
    const h = labelH;

    let bestCand = CANDIDATE_OFFSETS[0];
    let bestScore = Infinity;

    for (let i = 0; i < CANDIDATE_OFFSETS.length; i++) {
      const cand = CANDIDATE_OFFSETS[i];
      const cx = lb.x + cand.dx;
      const cy = lb.y + cand.dy - h * 0.5;
      const box = {
        left: cx - w * 0.5 - pad,
        right: cx + w * 0.5 + pad,
        top: cy - h * 0.5 - pad,
        bottom: cy + h * 0.5 + pad,
      };

      let penalty = i * 4.5; // 轻微倾向默认正上方位置
      // 边界惩罚
      if (box.left < 8 || box.right > viewportW - 8 || box.top < 44 || box.bottom > viewportH - 44) {
        penalty += 500;
      }

      for (const p of placedBoxes) {
        const area = overlapArea(box, p);
        if (area > 0) {
          penalty += 1000 + area * 4;
        }
      }

      // 同时避免压住其他城市锚点中心
      for (const other of sorted) {
        if (other.id === lb.id) continue;
        if (
          other.x >= box.left &&
          other.x <= box.right &&
          other.y >= box.top &&
          other.y <= box.bottom
        ) {
          penalty += 650;
        }
      }

      if (penalty < bestScore) {
        bestScore = penalty;
        bestCand = cand;
        if (penalty < 1) break; // 无碰撞最优位直接命中
      }
    }

    const finalX = lb.x + bestCand.dx;
    const finalY = lb.y + bestCand.dy;
    placedBoxes.push({
      left: finalX - w * 0.5 - pad,
      right: finalX + w * 0.5 + pad,
      top: finalY - h - pad,
      bottom: finalY + pad,
    });

    resultMap.set(lb.id, {
      ...lb,
      anchorX: lb.x,
      anchorY: lb.y,
      x: finalX,
      y: finalY,
      width: w,
      height: h,
      hasLeader: bestCand.leader,
    });
  }

  // 保持原始顺序输出
  const items = rawLabels.map((lb) => resultMap.get(lb.id)).filter(Boolean);
  return { items, compact, crowdHidden: false };
}
