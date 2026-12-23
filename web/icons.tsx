// One picture per puzzle, in the order of PUZZLES. The board draws them too.
export const ICONS = [
  'M4 19V6h6M4 12h4M20 19V6h-6M20 12h-4',
  'M5 5h14v14H5zM9 9h.01M12 12h.01M15 15h.01',
  'M5 18v-2M12 18v-6M19 18V7',
  'M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13',
  'M3 9h7a5 5 0 0 1 5 5v7M3 5v8M11 21h8',
  'M5 19 19 5M9.5 5H19v9.5',
  'M12 7v12M12 11C10 4 3 4 4 9c.6 3 4 4 8 3M12 11c2-7 9-7 8-2-.6 3-4 4-8 3M12 12c-5 0-6 3-5 5s4 2 5-2M12 12c5 0 6 3 5 5s-4 2-5-2',
];
export const Icon = ({ type }: { type: number }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[type]} /></svg>;
