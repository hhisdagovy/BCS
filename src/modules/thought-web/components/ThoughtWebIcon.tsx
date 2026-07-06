import type { SVGProps } from 'react'

export type ThoughtWebIconName =
  | 'calendar'
  | 'chevronDown'
  | 'clock'
  | 'collapse'
  | 'copy'
  | 'expand'
  | 'filter'
  | 'fit'
  | 'hand'
  | 'legend'
  | 'link'
  | 'network'
  | 'nodes'
  | 'rotate'
  | 'search'
  | 'spark'
  | 'star'
  | 'zoomIn'
  | 'zoomOut'

interface ThoughtWebIconProps extends SVGProps<SVGSVGElement> {
  name: ThoughtWebIconName
  size?: number
}

const paths: Record<ThoughtWebIconName, React.ReactNode> = {
  calendar: (
    <>
      <path d="M6 2v3M18 2v3M3 8h18" />
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M7 12h3M14 12h3M7 16h3M14 16h3" />
    </>
  ),
  chevronDown: <path d="m7 10 5 5 5-5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  collapse: <path d="m14 7-5 5 5 5" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  expand: (
    <>
      <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
      <path d="m3 8 6-6M21 8l-6-6M3 16l6 6M21 16l-6 6" />
    </>
  ),
  filter: (
    <>
      <path d="M4 6h16M7 12h10M10 18h4" />
      <circle cx="8" cy="6" r="1.5" />
      <circle cx="15" cy="12" r="1.5" />
      <circle cx="12" cy="18" r="1.5" />
    </>
  ),
  fit: (
    <>
      <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
      <path d="M9 9h6v6H9z" />
    </>
  ),
  hand: (
    <path d="M8 11V6a2 2 0 0 1 4 0v4-6a2 2 0 0 1 4 0v6-4a2 2 0 0 1 4 0v7c0 5-3 8-8 8-3 0-5-2-7-5l-2-3a2 2 0 0 1 3-2l2 2" />
  ),
  legend: (
    <>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <circle cx="5" cy="6" r="1.5" />
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="5" cy="18" r="1.5" />
    </>
  ),
  link: (
    <>
      <path d="m10 13 4-4" />
      <path d="M7.5 16.5 5 19a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0" transform="translate(3 -3)" />
      <path d="m16.5 7.5 2.5-2.5a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" transform="translate(-3 3)" />
    </>
  ),
  network: (
    <>
      <circle cx="12" cy="4" r="2" />
      <circle cx="5" cy="18" r="2" />
      <circle cx="19" cy="18" r="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="m12 6v3.5M10 13.5 6.5 17M14 13.5l3.5 3.5" />
    </>
  ),
  nodes: (
    <>
      <circle cx="5" cy="12" r="2.5" />
      <circle cx="19" cy="6" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="m7.5 11 9-4M7.5 13l9 4" />
    </>
  ),
  rotate: (
    <>
      <path d="M21 2v6h-6" />
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4 4" />
    </>
  ),
  spark: (
    <path d="m12 2 1.5 6.5L20 10l-6.5 1.5L12 18l-1.5-6.5L4 10l6.5-1.5L12 2ZM19 17l.7 2.3L22 20l-2.3.7L19 23l-.7-2.3L16 20l2.3-.7L19 17Z" />
  ),
  star: (
    <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
  ),
  zoomIn: (
    <>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="M10.5 7v7M7 10.5h7M16 16l5 5" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="M7 10.5h7M16 16l5 5" />
    </>
  ),
}

export function ThoughtWebIcon({
  name,
  size = 18,
  ...props
}: ThoughtWebIconProps) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height={size}
      viewBox="0 0 24 24"
      width={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      {...props}
    >
      {paths[name]}
    </svg>
  )
}
