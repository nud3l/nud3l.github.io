const KATEX_LINK_ID = 'katex-stylesheet';
const KATEX_HREF =
  'https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css';
const KATEX_INTEGRITY =
  'sha384-GvrOXuhMATgEsSwCs4smOFZETtY0GPSDNNnoGn0vu99EC3Wrt47LNJi6nHM4A8za';

function ensureKatexStylesheet(): void {
  if (typeof document === 'undefined') {
    return;
  }
  if (document.getElementById(KATEX_LINK_ID)) {
    return;
  }
  if (!document.querySelector('.katex')) {
    return;
  }
  const link = document.createElement('link');
  link.id = KATEX_LINK_ID;
  link.rel = 'stylesheet';
  link.href = KATEX_HREF;
  link.integrity = KATEX_INTEGRITY;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}

ensureKatexStylesheet();

export function onRouteDidUpdate(): void {
  ensureKatexStylesheet();
}
