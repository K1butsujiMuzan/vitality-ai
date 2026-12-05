import type { SVGProps } from 'react'

const paths = {
  home: 'm3 10 9-7 9 7v11h-6v-7H9v7H3Z',
  user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M12 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  folder: 'M3 5h6l2 3h10v13H3Z',
  tasks: 'M9 4H5v18h14V4h-4M9 2h6v5H9ZM8 12h8M8 16h8',
  layers: 'm3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5',
  archive: 'M3 3h18v5H3ZM5 8v13h14V8M10 12h4',
  chat: 'M21 11a9 9 0 0 1-9 9H8l-5 2 1-6a9 9 0 1 1 17-5Z',
  search: 'm16 16 5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  bell: 'M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10M10 21h4M12 1v1',
  chevron: 'm9 5 7 7-7 7',
  plus: 'M12 4v16M4 12h16',
  attach: 'm8 13 7-7a2 2 0 0 1 3 3l-9 9a4 4 0 0 1-6-6L13 2a6 6 0 0 1 8 8L10 21',
  send: 'm22 2-7 20-4-9-9-4 20-7ZM11 13 22 2',
  document: 'M5 2h9l5 5v15H5ZM14 2v6h5M8 13h8M8 17h6',
  shield: 'm12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6ZM8 11l3 3 5-6',
  compare: 'M3 3h13v14H3ZM8 7h13v14H8Z',
  history:
    'M5 5h14v14H5ZM5 5l14 14M19 5 5 19M3 3h4v4H3ZM17 3h4v4h-4ZM3 17h4v4H3ZM17 17h4v4h-4Z',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 16h12l1-16M10 10v8M14 10v8',
  calendar: 'M3 5h18v17H3ZM7 2v6M17 2v6M3 11h18',
  database:
    'M3 5c0-4 18-4 18 0s-18 4-18 0Zm0 0v14c0 4 18 4 18 0V5M3 12c0 4 18 4 18 0',
  check: 'm5 12 4 4L19 6',
  close: 'm5 5 14 14M19 5 5 19',
  menu: 'M3 6h18M3 12h18M3 18h18',
  sparkle: 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10C11 16 8 13 2 12c6-1 9-4 10-10Z',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2',
} as const

export type AppIconName = keyof typeof paths

export default function AppIcon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: AppIconName }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  )
}
