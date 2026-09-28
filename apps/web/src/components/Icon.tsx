/** Hairline icon set (1.5px strokes) — restrained, editorial. */
const P: Record<string, string> = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  upload: 'M12 16V4M7 9l5-5 5 5M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5 4 4 3-3L20 16M15.5 8.5h.01',
  video: 'M4 6h11v12H4zM15 10l5-3v10l-5-3',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M9.5 12h6M9.5 15.5h6',
  play: 'M8 5.5v13l11-6.5z',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13',
  drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  bell: 'M6 16V11a6 6 0 1112 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 004 0',
  mail: 'M3.5 6h17v12h-17zM3.5 6.5L12 13l8.5-6.5',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  clapper: 'M4 10h16v10H4zM4 10l2.5-5.5L20 4.5 20 10M9 4.8l2 5M14.5 4.6l2 5.2',
  camera: 'M4 8h3l2-2.5h6L17 8h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  pin: 'M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  calendar: 'M4.5 6h15v14h-15zM4.5 10h15M8.5 3.5v4M15.5 3.5v4',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.5V12l3 2',
  card: 'M3.5 6h17v12h-17zM3.5 10h17M7 14.5h4',
  receipt: 'M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5zM9 8h6M9 11.5h6M9 15h3',
  shield: 'M12 3.5l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6.5z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  settings: 'M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.4 7.4 0 01-2 1.2L14.8 21h-4l-.3-2.4a7.4 7.4 0 01-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 010-2.9L4.6 9.3l2-3.4 1.9.7a7.4 7.4 0 012-1.2l.3-2.4h4l.3 2.4a7.4 7.4 0 012 1.2l1.9-.7 2 3.4-1.6 1.3a7.6 7.6 0 010 2.9z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  chevron: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  send: 'M4 12l16-8-6 16-2.5-6.5z',
  sparkle: 'M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 5v6h-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  history: 'M3.5 12a8.5 8.5 0 102.5-6M3.5 4.5V9H8M12 7.5V12l3 2',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  star: 'M12 3.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7-5.1-2.8-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 19.5c.9-3 3.4-4.5 6.5-4.5s5.6 1.5 6.5 4.5M16 4.5a3.5 3.5 0 010 6.5M18 15c2 .6 3.1 2.1 3.5 4.5',
  mask: 'M4 5c5 2 11 2 16 0v6c0 5-3.6 8.5-8 8.5S4 16 4 11zM8 10.5h2.5M13.5 10.5H16M9 14.5c1.8 1.3 4.2 1.3 6 0',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.5M12 7.5h.01',
  alert: 'M12 4l9 16H3zM12 10v4.5M12 17.5h.01',
};

export function Icon({ name, size = 18, stroke = 1.5, className, title }: { name: keyof typeof P | string; size?: number; stroke?: number; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={P[name] ?? P.info} />
    </svg>
  );
}
