export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface DropdownPlacementInput {
  triggerRect: RectLike;
  viewportWidth: number;
  viewportHeight: number;
  menuWidth: number;
  itemCount: number;
  estimatedItemHeight?: number;
  margin?: number;
}

export interface DropdownPlacement {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  direction: 'down' | 'up';
}

export function computeDropdownPlacement({
  triggerRect,
  viewportWidth,
  viewportHeight,
  menuWidth,
  itemCount,
  estimatedItemHeight = 38,
  margin = 10,
}: DropdownPlacementInput): DropdownPlacement {
  const safeVw = Math.max(240, viewportWidth);
  const safeVh = Math.max(240, viewportHeight);
  const gap = 6;

  // Enforce "max-height: min(70vh, 500px)" cap
  const viewportCap = Math.min(Math.floor(safeVh * 0.7), 500);
  const desiredContentHeight = Math.max(80, itemCount * estimatedItemHeight + 16);

  const spaceBelow = Math.max(0, safeVh - triggerRect.bottom - gap - margin);
  const spaceAbove = Math.max(0, triggerRect.top - gap - margin);

  const openUp =
    spaceBelow < Math.min(desiredContentHeight, 220) && spaceAbove > spaceBelow;
  const direction: 'down' | 'up' = openUp ? 'up' : 'down';

  const availableVertical = direction === 'down' ? spaceBelow : spaceAbove;
  const maxHeight = Math.max(
    110,
    Math.min(viewportCap, availableVertical || viewportCap)
  );

  // Width never exceeds viewport minus horizontal margins
  const maxAllowedWidth = Math.max(140, safeVw - margin * 2);
  const width = Math.min(
    Math.max(triggerRect.width, menuWidth),
    maxAllowedWidth
  );

  // If aligning to trigger left overflows right, anchor menu right edge to trigger right edge
  let left = triggerRect.left;
  if (triggerRect.left + width > safeVw - margin) {
    left = triggerRect.right - width;
  }
  if (left + width > safeVw - margin) {
    left = safeVw - margin - width;
  }
  if (left < margin) {
    left = margin;
  }

  if (direction === 'down') {
    const top = Math.min(
      Math.max(margin, triggerRect.bottom + gap),
      Math.max(margin, safeVh - margin - 110)
    );
    return {
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      maxHeight: Math.round(maxHeight),
      direction,
    };
  }

  const bottom = Math.min(
    Math.max(margin, safeVh - triggerRect.top + gap),
    Math.max(margin, safeVh - margin - 110)
  );
  return {
    left: Math.round(left),
    bottom: Math.round(bottom),
    width: Math.round(width),
    maxHeight: Math.round(maxHeight),
    direction,
  };
}
