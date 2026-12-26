import type { SVGProps } from 'react'

type IconName =
  | 'home' | 'compass' | 'library' | 'chart' | 'grid' | 'book' | 'sparkles' | 'tools' | 'settings'
  | 'plus' | 'search' | 'star' | 'starFill' | 'check' | 'play' | 'pause' | 'stop' | 'metronome' | 'tuner'
  | 'music' | 'chevronRight' | 'chevronDown' | 'trash' | 'edit' | 'download' | 'upload' | 'close'
  | 'mic' | 'timer' | 'flag' | 'logout' | 'guitar' | 'list' | 'info' | 'warning' | 'cloud' | 'refresh'
  | 'link' | 'arrowLeft' | 'zoomIn' | 'zoomOut' | 'loop' | 'save' | 'folder' | 'sparkle'
  | 'bolt' | 'wave' | 'layers'

const PATHS: Record<IconName, string> = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5.2-5.2 2 2-5.2 5.2-2Z',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM17 5l3 14',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5Zm0 0V20.5M8 7h8M8 11h6',
  sparkles: 'M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8',
  tools: 'M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.8 2.8 0 0 1-4-4l9.4-9.4a4 4 0 0 0-1-1ZM6 18h.01',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8.4-3a8.4 8.4 0 0 0-.1-1.3l2-1.5-2-3.4-2.3 1a8 8 0 0 0-2.2-1.3L15.4 3h-4l-.4 2.4A8 8 0 0 0 8.8 6.7l-2.3-1-2 3.4 2 1.5A8.4 8.4 0 0 0 6.4 12c0 .4 0 .9.1 1.3l-2 1.5 2 3.4 2.3-1a8 8 0 0 0 2.2 1.3l.4 2.5h4l.4-2.5a8 8 0 0 0 2.2-1.3l2.3 1 2-3.4-2-1.5c.1-.4.1-.9.1-1.3Z',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.5-4.5',
  bolt: 'm13 2-8 12h5l-1 8 8-12h-5l1-8Z',
  wave: 'M2 12h3l2-7 3 14 3-11 2 4h5',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm9 9-9 5-9-5m18 4-9 5-9-5',
  star: 'm12 3.5 2.7 5.6 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.2 10l6.1-.9L12 3.5Z',
  starFill: 'm12 3.5 2.7 5.6 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.2 10l6.1-.9L12 3.5Z',
  check: 'm4 12.5 5 5L20 6.5',
  play: 'M8 5.5v13l11-6.5-11-6.5Z',
  pause: 'M9 5h2.5v14H9zM14 5h2.5v14H14z',
  stop: 'M6 6h12v12H6z',
  metronome: 'M9 3h6l3 18H6L9 3Zm3 4v11M12 7l4 10',
  tuner: 'M12 3v18M6 8v8M18 8v8M3 11v2M21 11v2',
  music: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  chevronRight: 'm9 5 7 7-7 7',
  chevronDown: 'm5 9 7 7 7-7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  edit: 'M4 20h4l10-10-4-4L4 16v4Zm11-15 4 4',
  download: 'M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 20h16',
  upload: 'M12 16V4m0 0 4.5 4.5M12 4 7.5 8.5M4 20h16',
  close: 'M6 6l12 12M18 6 6 18',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Zm7 9a7 7 0 0 1-14 0M12 19v3',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-13v5l3 2M9 2h6',
  flag: 'M5 21V4h9l-1 3h6l-1.5 5L18 17h-6l1-3H5',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  guitar: 'M14 4l6 6M9.5 9.5a4.5 4.5 0 1 0 5 5L20 9l-1-1-1-1-5.5 5.5M7 15h.01',
  list: 'M4 6h16M4 12h16M4 18h11',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13h.01M11 12h1v5',
  warning: 'M12 3 2.5 20h19L12 3Zm0 6v5m0 3h.01',
  cloud: 'M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 17.5 18H7Z',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5',
  link: 'M10 13a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 4.3L11.5 6M14 11a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 19.7L12.5 18',
  arrowLeft: 'M20 12H4m0 0 6-6m-6 6 6 6',
  zoomIn: 'M11 8v6M8 11h6M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.5-4.5',
  zoomOut: 'M8 11h6M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.5-4.5',
  loop: 'M4 12V8a4 4 0 0 1 4-4h9l-2.5-2.5M20 12v4a4 4 0 0 1-4 4H7l2.5 2.5',
  save: 'M5 3h11l3 3v15H5V3Zm3 0v6h8V3M8 14h8v7H8v-7Z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
  sparkle: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8L12 4Z',
}

export function Icon({ name, size = 18, ...props }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  const filled = name === 'starFill'
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
      {...props}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export type { IconName }
