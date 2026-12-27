// Inline silhouettes also work on hosts with restrictive font and image policies.
const shapes: Record<string, string> = {
  peão: 'M8 18c0-3 2-4 2-7a4 4 0 1 1 4 0c0 3 2 4 2 7M6 21h12',
  cavalo: 'M5 18c0-4 8-5 8-10l-5 4-4-2 5-7 4 1 2-2c4 4 4 10 4 16ZM10 7h.3M4 21h16',
  bispo: 'M6 18q6-3 12 0M9 15C3 10 9 7 12 2c4 5 9 9 3 13M15 7l-4 4M5 21h14',
  torre: 'M6 18l2-9-3-3V2h3v3h3V2h2v3h3V2h3v4l-3 3 2 9ZM8 9h8M5 21h14',
  dama: 'M6 17 3 6l5 5 4-8 4 8 5-5-3 11ZM6 21h12M3 4h.1M21 4h.1',
  rei: 'M12 2v6M9 4h6M6 17C1 10 5 6 12 10c7-4 11 0 6 7ZM12 10v5M6 21h12',
};

export function pieceLabel(tag: 'h3' | 'p', text: string) {
  const node = document.createElement(tag);
  const parts = text.split(/\b(peão|cavalo|bispo|torre|dama|rei)\b/gi);
  const ns = 'http://www.w3.org/2000/svg';
  for (const part of parts) {
    const shape = shapes[part.toLowerCase()];
    if (typeof shape !== 'string') { node.append(part); continue; }
    const icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-label', part);
    icon.setAttribute('role', 'img');
    const title = document.createElementNS(ns, 'title');
    title.textContent = part;
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', shape);
    icon.append(title, path);
    node.append(icon);
  }
  return node;
}
