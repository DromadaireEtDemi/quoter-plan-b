import { memo, useMemo } from "react";
import { type Point, polygonLabelPoint, polylineMidpoint } from "../core/geometry";
import { measurementValues } from "../core/measure";
import type { Group, Measurement, Page } from "../core/model";
import { type DisplaySettings, formatArea, formatLength } from "../core/units";
import { apply, type Matrix } from "./view";

interface Props {
  measurements: Measurement[];
  groups: Map<string, Group>;
  page: Page;
  matrix: Matrix;
  display: DisplaySettings;
}

interface Label {
  id: string;
  anchor: Point;
  title: string;
  value: string;
  color: string;
}

/** Measurement bubbles: label and value, placed on each shape. */
export const LabelsLayer = memo(function LabelsLayer({
  measurements,
  groups,
  page,
  matrix,
  display,
}: Props) {
  const labels = useMemo<Label[]>(
    () =>
      measurements.flatMap((m) => {
        const group = groups.get(m.groupId);
        if (!group?.visible) return [];
        const values = measurementValues(m, page, group);
        const value =
          values.kind === "area"
            ? formatArea(values.netArea, display)
            : values.wall
              ? `${formatLength(values.length, display)} · ${formatArea(values.wall.netArea, display)}`
              : formatLength(values.length, display);
        return [
          {
            id: m.id,
            anchor: m.kind === "area" ? polygonLabelPoint(m.points) : polylineMidpoint(m.points),
            title: m.label.trim(),
            value,
            color: group.color,
          },
        ];
      }),
    [measurements, groups, page, display],
  );
  return (
    <div className="labels-layer">
      {labels.map((label) => {
        const at = apply(matrix, label.anchor);
        return (
          <div
            key={label.id}
            className="measure-label"
            data-label-for={label.id}
            style={{
              transform: `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`,
              borderColor: label.color,
            }}
          >
            {label.title && <span className="measure-label-title">{label.title}</span>}
            <span className="measure-label-value">{label.value}</span>
          </div>
        );
      })}
    </div>
  );
});
