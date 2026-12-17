declare module "polylabel" {
  /** Pole of inaccessibility of a polygon given as GeoJSON-like rings. */
  export default function polylabel(
    polygon: number[][][],
    precision?: number,
    debug?: boolean,
  ): [number, number] & { distance: number };
}
