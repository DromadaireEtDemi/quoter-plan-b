import { memo, useMemo } from "react";
import { netSurfaceRings, type Point } from "../core/geometry";
import type { Group, Measurement } from "../core/model";
import { cssMatrix, type Matrix } from "./view";

interface Props {
  measurements: Measurement[];
  groups: Map<string, Group>;
  matrix: Matrix;
  zoom: number;
  selectedId: string | null;
}

function ringPath(points: readonly Point[], close: boolean): string {
  if (points.length === 0) return "";
  const [first, ...rest] = points;
  return `M${first.x} ${first.y}${rest.map((p) => `L${p.x} ${p.y}`).join("")}${close ? "Z" : ""}`;
}

const AreaShape = memo(function AreaShape({
  measurement,
  color,
  selected,
}: {
  measurement: Measurement & { kind: "area" };
  color: string;
  selected: boolean;
}) {
  const fill = useMemo(
    () =>
      netSurfaceRings(measurement.points, measurement.deductions)
        .map((r) => ringPath(r, true))
        .join(""),
    [measurement.points, measurement.deductions],
  );
  return (
    <g data-measurement-id={measurement.id}>
      <path
        d={fill}
        fill={color}
        fillOpacity={selected ? 0.35 : 0.22}
        fillRule="evenodd"
        stroke="none"
      />
      <path
        d={ringPath(measurement.points, true)}
        fill="none"
        stroke={color}
        strokeWidth={selected ? 3 : 2}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
      {measurement.deductions.map((ring, i) => (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: deductions have no identity of their own
          key={i}
          d={ringPath(ring, true)}
          fill="url(#qpb-hatch)"
          stroke={color}
          strokeWidth={1.5}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
});

const LengthShape = memo(function LengthShape({
  measurement,
  color,
  selected,
}: {
  measurement: Measurement;
  color: string;
  selected: boolean;
}) {
  const d = ringPath(measurement.points, false);
  return (
    <g data-measurement-id={measurement.id}>
      <path
        d={d}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={selected ? 4 : 3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
});

/** Measurements of the current page, drawn in plan coordinates. */
export const ShapesLayer = memo(function ShapesLayer({
  measurements,
  groups,
  matrix,
  zoom,
  selectedId,
}: Props) {
  const hatch = 8 / zoom;
  return (
    <svg className="shapes-layer" aria-hidden="true">
      <defs>
        <pattern
          id="qpb-hatch"
          patternUnits="userSpaceOnUse"
          width={hatch}
          height={hatch}
          patternTransform="rotate(45)"
        >
          <line
            x1={0}
            y1={0}
            x2={0}
            y2={hatch}
            stroke="#333"
            strokeOpacity={0.55}
            strokeWidth={1.5 / zoom}
          />
        </pattern>
      </defs>
      <g transform={cssMatrix(matrix)}>
        {measurements.map((m) => {
          const group = groups.get(m.groupId);
          if (!group?.visible) return null;
          return m.kind === "area" ? (
            <AreaShape
              key={m.id}
              measurement={m}
              color={group.color}
              selected={m.id === selectedId}
            />
          ) : (
            <LengthShape
              key={m.id}
              measurement={m}
              color={group.color}
              selected={m.id === selectedId}
            />
          );
        })}
      </g>
    </svg>
  );
});
