export const SCALE_POINTS = 5;
export function validScores(values, points = SCALE_POINTS, allowHold = true) {
  return (
    Array.isArray(values) &&
    values.length === 4 &&
    values.every(
      (value) =>
        Number.isInteger(value) &&
        value >= (allowHold ? 0 : 1) &&
        value <= points,
    )
  );
}
