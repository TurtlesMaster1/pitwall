// Stroke icons share a 24px grid with the race controls.
const paths = {
  race: 'M5 21V4c5-5 9 5 16 0v11c-7 5-11-5-16 0',
  schedule: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18M8 15h1m3 0h1',
  standings: 'M7 3h10v5q0 7-5 7T7 8zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-4 1h8',
  markets: 'M3 18l7-7 4 4 7-9m-6 0h6v6',
  garage: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  shrink: 'M4 9h5V4m6 0v5h5M9 20v-5H4m11 5v-5h5',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  center: 'M12 2v4m0 12v4M2 12h4m12 0h4M12 5a7 7 0 1 0 .01 0M12 11v2',
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
  chase: 'M3 17v-5l3-6h12l3 6v5H3zm0-6h18M6 14h2m8 0h2M5 18v1m14-1v1',
  tv: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  cockpit: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 11q10-5 20 0m-20 2q8 0 8 8m4 0q0-8 8-8M11 13h2',
  heli: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  down: 'M6 9l6 6 6-6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  close: 'M6 6l12 12M6 18L18 6',
  moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z',
  sun: 'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  pause: 'M9 5v14m6-14v14',
  play: 'M6 4l13 8-13 8z',
  swap: 'M8 4v16m-4-4 4 4 4-4m4 4V4m-4 4 4-4 4 4',
  check: 'M4 12l5 5L20 6',
  bolt: 'M14 2L4 14h7l-1 8 10-12h-7z',
  timer: 'M4 14a8 8 0 1 0 16 0 8 8 0 0 0-16 0M10 2h4M12 6V2m0 12 3-3M18 8l2-2',
  radio: 'M2 11v2m4-5v8m4-13v18m4-15v12m4-9v6m4-4v2',
};
export const icon = (key) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${key === 'pause' ? 4 : 1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;

export const helmet = (color) => `<svg viewBox="0 0 36 32" aria-hidden="true">
  <path d="M3 22C-1 9 6 2 17 2q12 0 14 12l3 12-18 4L4 26Z" fill="${color}"/>
  <path d="M3 15Q5 4 17 4L6 12l13-3L2 20Z" fill="#fff" opacity=".8"/>
  <path d="M2 20l12 5 19-4 1 5-18 4-12-4Z" opacity=".26"/>
  <path d="M14 13l17-2 2 8-14 1q-6 0-5-7" fill="#121216"/>
  <path d="M16 14l12-1-11 3" fill="#fff" opacity=".7"/>
</svg>`;

let serial = 0;
export function car(color, num) {
  const id = ++serial;
  return `<svg viewBox="0 0 340 82" class="car" aria-hidden="true" style="color:${color}">
    <defs>
      <linearGradient id="paint${id}" x2="0" y2="1"><stop stop-color="white" stop-opacity=".6"/><stop offset=".35" stop-color="white" stop-opacity="0"/><stop offset=".77" stop-opacity=".32"/><stop offset="1" stop-opacity=".8"/></linearGradient>
      <radialGradient id="rubber${id}"><stop stop-color="#121315"/><stop offset=".68" stop-color="#232326"/><stop offset=".91" stop-color="#121214"/><stop offset="1" stop-color="#434346"/></radialGradient>
    </defs>
    <ellipse cx="170" cy="73" rx="169" ry="4" fill="#111" opacity=".18"/>
    <path fill="#17171b" d="M3 8h34l-4 28 48 13 123-23 11 5 19 19 92 9 11 11-267-1L17 56z"/>
    <path fill="currentColor" d="M3 9h32l-5 20H9zm55 32 60-26 29-9 9 1 7 19 57 5 89 21 15 10-103-4-17 8H83z"/>
    <path fill="url(#paint${id})" d="M55 44l63-29 29-9 9 1 7 19 57 5 89 21 15 10-103-4-17 8H83z"/>
    <path fill="#18191c" d="M72 41l41-12 38-9 12 9-39 3-24 12 81-6-16 15-52 7 96 1-12 6H70zM307 55l26-1-3 12-23 2z"/>
    <path stroke="#18191c" stroke-width="4" fill="none" d="M167 30l-3-13 43 2-5 14m-20-5v-4"/>
    <path fill="white" d="M119 42l72-6-8 4-73 6zM6 14h24l-2 4H8z"/>
    <text x="131" y="23" font-size="14" font-weight="900" fill="white" font-style="italic">${num}</text>
    ${[60, 267]
      .map(
        (x) => `<g transform="translate(${x} 51)">
      <circle r="24" fill="url(#rubber${id})"/><circle r="20" fill="none" stroke="#ffe16d" stroke-width="1.2"/>
      <circle r="16" stroke="#080809" fill="#2e3032" stroke-width="3"/><circle r="13" fill="#141517"/>
      <circle r="6" fill="#28292b"/><circle r="2" fill="#bdbec0"/>
    </g>`,
      )
      .join('')}
  </svg>`;
}
