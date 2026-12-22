/** Outline icon set: rounded 1.8px strokes on a 24px grid, drawn to sit inside a soft blue circle. */
const P: Record<string, string> = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2',
  image: 'M6 4h12a3 3 0 013 3v10a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3zM8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM3.5 17.5l5-5 4 4 3-3 5 5',
  video: 'M5 6h8a3 3 0 013 3v6a3 3 0 01-3 3H5a3 3 0 01-3-3V9a3 3 0 013-3zM16 10l5-3v10l-5-3',
  doc: 'M7 3h6l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM13 3v5h5M9 13h6M9 17h6',
  play: 'M8 5.5v13l11-6.5z',
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 002 2h8a2 2 0 002-2l1-12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2',
  drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  eye: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7S2.5 12 2.5 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M3 3l18 18M10.6 5.2A9.5 9.5 0 0112 5c6 0 9.5 7 9.5 7a15.500 15.500 0 01-3.200 4M6.500 6.600C4 8.300 2.500 12 2.500 12s3.500 7 9.500 7c1.600 0 3-.4 4.200-1M9.900 9.900a3 3 0 004.200 4.200',
  lock: 'M7 11h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2v-6a2 2 0 012-2zM8 11V8a4 4 0 018 0v3M12 15v2',
  bell: 'M6 16V11a6 6 0 1112 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 004 0',
  mail: 'M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM3.5 7.5L12 13l8.5-5.5',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM5 20c1-3.500 3.800-5.500 7-5.500s6 2 7 5.500',
  film: 'M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4',
  clapper: 'M5 10h14a1 1 0 011 1v8a1 1 0 01-1 1H5a1 1 0 01-1-1v-8a1 1 0 011-1zM4 10l2-5 14-1 .5 5M9.500 4.700l1.500 5.300M14.700 4.300l1.500 5.700',
  camera: 'M4 8h3l2-2.500h6L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM12 17a4 4 0 100-8 4 4 0 000 8z',
  pin: 'M12 21s7-6.200 7-11.500a7 7 0 10-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5z',
  calendar: 'M6 5h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM4 10h16M8 3v4M16 3v4',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7.500V12l3 2',
  card: 'M5 6h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zM3 10.500h18M7 15h3',
  receipt: 'M6 3.500h12v17l-2-1.500-2 1.500-2-1.500-2 1.500-2-1.500-2 1.500zM9 8h6M9 11.500h6M9 15h3',
  shield: 'M12 3.500l7.500 3v5.500c0 4.500-3.200 8-7.500 9.500-4.300-1.500-7.500-5-7.500-9.500V6.500zM9 12l2.200 2.200L15.500 10',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  settings: 'M12 15.500a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM19.400 13.500l1.600 1.200-2 3.400-1.900-.7a7.400 7.400 0 01-2 1.200L14.800 21h-4l-.3-2.400a7.400 7.400 0 01-2-1.200l-1.900.7-2-3.400 1.600-1.200a7.600 7.600 0 010-2.900L4.600 9.300l2-3.400 1.900.7a7.400 7.400 0 012-1.200l.3-2.400h4l.3 2.400a7.400 7.400 0 012 1.200l1.900-.7 2 3.400-1.600 1.300a7.600 7.600 0 010 2.900z',
  grid: 'M5 4h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM15 4h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5a1 1 0 011-1zM5 14h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4a1 1 0 011-1zM15 14h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4a1 1 0 011-1z',
  layers: 'M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.500L12 17l8.500-4.500M3.500 16.500L12 21l8.500-4.500',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  copy: 'M9 8h9a2 2 0 012 2v9a2 2 0 01-2 2H9a2 2 0 01-2-2v-9a2 2 0 012-2zM5 16a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4',
  logout: 'M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 8l-4 4 4 4M6 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  chevron: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  send: 'M4 12l16-8-6 16-2.500-6.500z',
  sparkle: 'M12 3l1.800 5.400L19 10l-5.200 1.600L12 17l-1.800-5.400L5 10l5.200-1.600z',
  refresh: 'M20 11a8 8 0 10-2.300 5.700M20 5v6h-6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4',
  history: 'M3.500 12a8.500 8.500 0 102.500-6M3.500 4.500V9H8M12 7.500V12l3 2',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  star: 'M12 3.800l2.500 5.300 5.800.7-4.300 4 1.100 5.700-5.100-2.800-5.100 2.800 1.100-5.700-4.300-4 5.800-.7z',
  users: 'M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 19.500c.9-3 3.400-4.500 6.500-4.500s5.600 1.500 6.500 4.500M16 4.500a3.500 3.500 0 010 6.500M18 15c2 .6 3.100 2.100 3.500 4.500',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.500 2.700 3.500 5.700 3.500 9s-1 6.300-3.500 9c-2.500-2.700-3.500-5.700-3.500-9s1-6.300 3.500-9z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5.500M12 7.500h.01',
  alert: 'M12 4l9 16H3zM12 10v4.500M12 17.500h.01',
  note: 'M6 3.500h12a2 2 0 012 2V14l-6 6.500H6a2 2 0 01-2-2v-13a2 2 0 012-2zM14 20.500V16a1 1 0 011-1h5M8 8.500h8M8 12h5',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M18 13l-6 6-6-6',
  // Studio and role icons
  home: 'M4 11l8-7 8 7M6 10v9a1 1 0 001 1h3v-5h4v5h3a1 1 0 001-1v-9',
  folder: 'M3 7a2 2 0 012-2h4l2 3h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  award: 'M12 15a6 6 0 100-12 6 6 0 000 12zM8.500 14L7 21l5-3 5 3-1.500-7',
  idBadge: 'M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM12 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM8 17c.700-1.800 2.200-2.800 4-2.800s3.300 1 4 2.800',
  mask: 'M4 5c5 2 11 2 16 0v6c0 5-3.600 8.500-8 8.500S4 16 4 11zM8 10.500h2.500M13.500 10.500H16M9 14.500c1.800 1.300 4.200 1.300 6 0',
  music: 'M3 17a3 3 0 106 0 3 3 0 00-6 0zM13 16a3 3 0 106 0 3 3 0 00-6 0zM9 17V4h10v12M9 8h10',
  userStar: 'M10 11a4 4 0 100-8 4 4 0 000 8zM3.500 20c.900-3.200 3.300-5 6.500-5M18 13.600l.823 2.267 2.411.082-1.902 1.484.666 2.318L18 18.400l-1.998 1.351.666-2.318-1.902-1.484 2.411-.082z',
  swords: 'M4 4l11 11M12.500 17.500l5-5M15 15l4 4M20 4L9 15M11.500 17.500l-5-5M9 15l-4 4',
  armchair: 'M7 11V8a3 3 0 013-3h4a3 3 0 013 3v3M5 11a2 2 0 012 2v2h10v-2a2 2 0 114 0v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4a2 2 0 012-2zM6 20v1M18 20v1',
  userSquare: 'M6 3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6a3 3 0 013-3zM12 11a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM7 18c.800-2.200 2.600-3.200 5-3.200s4.200 1 5 3.200',
  reel: 'M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM10 9.500l5 2.500-5 2.500z',
  pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  briefcase: 'M5 8h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2v-8a2 2 0 012-2zM9 8V6a1 1 0 011-1h4a1 1 0 011 1v2M3 13h18',
  flame: 'M12 3c.600 3.200 4.500 4.800 4.500 9.500a4.500 4.500 0 01-9 0c0-1.800.800-3 1.800-4 .100 1.200.700 2 1.500 2.500C10.500 9 11 6 12 3z',
};

/** Icons an administrator can choose for a casting role. */
export const ROLE_ICONS: { value: string; label: string }[] = [
  { value: 'mask', label: 'Masks (acting)' },
  { value: 'music', label: 'Music (dance)' },
  { value: 'userStar', label: 'Person with star' },
  { value: 'swords', label: 'Swords (fighting)' },
  { value: 'users', label: 'People (background)' },
  { value: 'armchair', label: 'Armchair (senior)' },
  { value: 'userSquare', label: 'Person in frame' },
  { value: 'flame', label: 'Flame (stunts)' },
  { value: 'camera', label: 'Camera' },
  { value: 'film', label: 'Film' },
  { value: 'clapper', label: 'Clapperboard' },
  { value: 'star', label: 'Star' },
  { value: 'sparkle', label: 'Sparkle' },
  { value: 'user', label: 'Person' },
];

export function Icon({ name, size = 18, stroke = 1.8, className, title }: { name: keyof typeof P | string; size?: number; stroke?: number; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={P[name] ?? P.info} />
    </svg>
  );
}

/** An outline icon inside a soft blue circle (role cards, dashboard tiles). */
export function IconTile({ name, size = 'md', square }: { name: string; size?: 'sm' | 'md' | 'lg'; square?: boolean }) {
  const px = size === 'lg' ? 30 : size === 'sm' ? 20 : 24;
  return <span className={`icon-tile ${size === 'md' ? '' : size} ${square ? 'square' : ''}`}><Icon name={name} size={px} /></span>;
}
