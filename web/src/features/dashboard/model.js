/** Top of the scan chart axis: the maximum rounded up to one significant digit (85 → 90, 1234 → 2000). */
export function chartScale(values) {
  const max = Math.max(0, ...values.map(Number));
  if (!max) return 10;
  const power = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / power) * power;
}
