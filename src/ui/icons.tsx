const PATHS = {
  up: 'M12 20V5m-6 6 6-6 6 6',
  down: 'M12 4v15m-6-6 6 6 6-6',
  sprint: 'M4 6l6 6-6 6m8-12 6 6-6 6',
  pause: 'M9 5v14M15 5v14',
  light: 'M7.500 8.500h9v2.500l-2.500 3V21h-4v-7l-2.500-3zM12 5.500V3M6.800 5.800 5.200 4M17.200 5.800 18.800 4M12 16v1.500',
  poke: 'M4 20 17 7m0 0-1-3.5M17 7l3.5 1M15 9l-1.5-3.500M15 9l3.5 1.5',
  grab: 'M8 12.500V6.500a1.500 1.500 0 0 1 3 0V11m0-5.500a1.500 1.500 0 0 1 3 0V11m0-4a1.500 1.500 0 0 1 3 0v7.500c0 3.500-2 5.500-5 5.500-2.500 0-4-1-5.200-3.200L4.300 12.600a1.400 1.400 0 0 1 2.400-1.400L8 13',
  bag: 'M5.500 9h13l-1 11h-11zM8.500 9V7.500a3.500 3.500 0 0 1 7 0V9M6 14.500l5-5.500m-4.500 11L16 9M10 20l8-8.500M18 15l-5-6m4 11L8 9m5 11-7-8',
  soundOn: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11',
  soundOff: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5m0-5-5 5',
}

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
