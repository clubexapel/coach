export const pathKey = (pattern: string) => 'board:' + pattern;
export const boardAction = 'xc:board';
export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
  viewWidth: number;
  viewHeight: number;
}

export function validRegion(r: Region) {
  return !!r && [r.left, r.top, r.width, r.height, r.viewWidth, r.viewHeight].every(Number.isFinite)
    && r.left >= 0 && r.top >= 0 && r.width >= 120 && r.height >= 120
    && r.left + r.width <= r.viewWidth && r.top + r.height <= r.viewHeight
    && Math.abs(r.width / r.height - 1) <= 0.22;
}

export function crop(rect: Region, width: number, height: number) {
  const sx = width / rect.viewWidth;
  const sy = height / rect.viewHeight;
  const left = Math.floor(rect.left * sx);
  const top = Math.floor(rect.top * sy);
  return { left, top, width: Math.ceil((rect.left + rect.width) * sx) - left,
    height: Math.ceil((rect.top + rect.height) * sy) - top };
}
