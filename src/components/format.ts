/** A figure as the UI shows it: rounded, with thousands separators (12,500). */
export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');
