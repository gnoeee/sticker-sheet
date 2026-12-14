// Ruler tick spacing. Labels are plain millimetre numbers (0, 10, 20 …)
// spaced so they never crowd together, whatever the zoom level.

const LABEL_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export interface RulerSteps {
  /** Distance between numbered ticks, in mm. */
  label: number;
  /** Distance between small ticks, in mm (equal to `label` when there's no room for small ticks). */
  minor: number;
}

/** Pick tick spacing for a zoom level given as screen pixels per mm. */
export function rulerSteps(pxPerMm: number, minLabelPx = 50, minMinorPx = 5): RulerSteps {
  const label = LABEL_STEPS.find((s) => s * pxPerMm >= minLabelPx) ?? LABEL_STEPS[LABEL_STEPS.length - 1];
  const minor = [label / 10, label / 5, label / 2].find((m) => m * pxPerMm >= minMinorPx) ?? label;
  return { label, minor };
}

/** Short label text: whole numbers stay short ("120"), never "120 mm". */
export function rulerLabel(mm: number): string {
  const r = Math.round(mm * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}
