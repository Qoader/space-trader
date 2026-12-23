/** `n` rounded to the nearest multiple of `step`: prices and rewards end in 0 or 5. */
export const roundTo = (n: number, step: number): number => Math.round(n / step) * step;
