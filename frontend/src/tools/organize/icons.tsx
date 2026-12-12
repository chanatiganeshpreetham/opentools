const base = {
  viewBox: '0 0 24 24',
  width: 20,
  height: 20,
  'aria-hidden': true,
  focusable: false,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

export const RotateLeftIcon = () => (
  <svg {...base}>
    <path d="M3 4v5h5" />
    <path d="M3.5 9a9 9 0 1 1-.6 6" />
  </svg>
)
export const RotateRightIcon = () => (
  <svg {...base}>
    <path d="M21 4v5h-5" />
    <path d="M20.5 9a9 9 0 1 0 .6 6" />
  </svg>
)
export const TrashIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </svg>
)
export const GripIcon = () => (
  <svg {...base} fill="currentColor" stroke="none">
    <circle cx="9" cy="6" r="1.6" />
    <circle cx="15" cy="6" r="1.6" />
    <circle cx="9" cy="12" r="1.6" />
    <circle cx="15" cy="12" r="1.6" />
    <circle cx="9" cy="18" r="1.6" />
    <circle cx="15" cy="18" r="1.6" />
  </svg>
)
