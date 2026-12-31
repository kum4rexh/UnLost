const PATHS = {
  plus: "M10 4v12M4 10h12",
  minus: "M4 10h12",
  close: "m5 5 10 10M15 5 5 15",
  prev: "M12.5 4.5 7 10l5.5 5.5",
  next: "M7.5 4.5 13 10l-5.5 5.5",
  search: "M8.5 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Zm4.5-1 4 4",
  camera: "M3 7.5A1.5 1.5 0 0 1 4.5 6h2L8 4h4l1.5 2h2A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5ZM10 13.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Z",
  bell: "M5 8a5 5 0 0 1 10 0c0 4 1.5 5.5 1.5 5.5h-13S5 12 5 8Zm3.5 8.5h3",
  lock: "M5 9.5h10v7H5zM7 9.5V7a3 3 0 0 1 6 0v2.5",
  check: "m4.5 10.5 3.5 3.5 7.5-8",
  pin: "M10 17s5-4.5 5-8.5a5 5 0 0 0-10 0C5 12.5 10 17 10 17Zm0-6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  steps: "M3 15.5h4v-4h4v-4h4v-4h2",
  qr: "M3.5 3.5h5v5h-5zM11.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM11.5 11.5h2v2h-2zM16.5 11.5v2M11.5 16.5h2M16.5 16.5h-1",
  route: "M5 16.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM15 7.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 14.5h6a2.5 2.5 0 0 0 0-5H7a2.5 2.5 0 0 1 0-5h6",
  chart: "M3.5 16.5h13M6 13.5v-4M10 13.5v-9M14 13.5V8",
  person: "M10 9.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5ZM3.5 17c.6-3.2 3.2-5 6.5-5s5.9 1.8 6.5 5",
  grid: "M3.5 3.5h5v5h-5zM11.5 3.5h5v5h-5zM3.5 11.5h5v5h-5zM14 11.5v5M11.5 14h5",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg className="icon" viewBox="0 0 20 20" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M10 11Q10 8 13 8h9Q25 8 25 11v22c0 7 3.2 11 7 11s7-4 7-11V11q0-3 3-3h9q3 0 3 3v22.5C54 47.4 44.6 56 32 56S10 47.4 10 33.5Z" />
      <g transform="translate(32 23.5) rotate(22)">
        <polygon points="0,-15.5 -4.2,0 0,0" fill="#ff7446" />
        <polygon points="0,-15.5 4.2,0 0,0" fill="#e63e18" />
        <polygon points="0,15.5 -4.2,0 0,0" fill="#ef4b23" />
        <polygon points="0,15.5 4.2,0 0,0" fill="#b4240b" />
        <circle cx="0" cy="0" r="2.3" fill="#061014" stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
}
