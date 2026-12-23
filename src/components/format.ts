/** A figure as the UI shows it: rounded, with thousands separators (12,500). */
export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** A share as a whole percentage: 0.255 → "26%". */
export const pct = (p: number): string => `${Math.round(p * 100)}%`;
