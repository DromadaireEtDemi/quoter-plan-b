import type { PDFPageProxy, RenderTask } from "pdfjs-dist";
import { memo, useEffect, useRef, useState } from "react";
import type { Page } from "../core/model";
import { apply, cssMatrix, invert, type Matrix, multiply } from "../editor/view";
import { getImageUrl, getLoaded, getPdfPage } from "./documents";

interface Props {
  page: Page;
  /** Plan to screen transform (CSS pixels). */
  matrix: Matrix;
  width: number;
  height: number;
}

/** Longest side, in pixels, of the low-resolution render shown while panning and zooming. */
const OVERVIEW_SIZE = 2400;
/** Delay after the last view change before the sharp render starts. */
const DETAIL_DELAY_MS = 120;

const layerStyle = (transform: string): React.CSSProperties => ({
  position: "absolute",
  left: 0,
  top: 0,
  transformOrigin: "0 0",
  transform,
  pointerEvents: "none",
});

/** Renders the plan of a page: an image, or a PDF page rendered sharp for the current view. */
export const PlanLayer = memo(function PlanLayer({ page, matrix, width, height }: Props) {
  const [kind, setKind] = useState<"pdf" | "image" | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [pdfPage, setPdfPage] = useState<PDFPageProxy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setKind(null);
    setPdfPage(null);
    setImageUrl(null);
    setError(null);
    const loaded = getLoaded(page.documentId);
    if (!loaded) return;
    loaded
      .then(async (doc) => {
        if (cancelled) return;
        if (doc.kind === "image") {
          const url = await getImageUrl(page.documentId);
          if (!cancelled) {
            setImageUrl(url);
            setKind("image");
          }
        } else {
          const p = await getPdfPage(page.documentId, page.pageIndex);
          if (!cancelled) {
            setPdfPage(p);
            setKind("pdf");
          }
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [page.documentId, page.pageIndex]);

  if (error) return <div className="plan-error">Plan illisible : {error}</div>;
  if (kind === "image" && imageUrl) {
    return (
      <img
        src={imageUrl}
        alt=""
        draggable={false}
        width={page.width}
        height={page.height}
        style={{ ...layerStyle(cssMatrix(matrix)), maxWidth: "none", background: "#fff" }}
      />
    );
  }
  if (kind === "pdf" && pdfPage) {
    return <PdfLayer page={page} pdfPage={pdfPage} matrix={matrix} width={width} height={height} />;
  }
  return null;
});

interface PdfProps extends Props {
  pdfPage: PDFPageProxy;
}

function PdfLayer({ page, pdfPage, matrix, width, height }: PdfProps) {
  const overviewRef = useRef<HTMLCanvasElement>(null);
  const detailRef = useRef<HTMLCanvasElement>(null);
  const [overviewScale, setOverviewScale] = useState(0);
  const [rendered, setRendered] = useState<{
    matrix: Matrix;
    width: number;
    height: number;
  } | null>(null);

  // Low-resolution render of the whole page, shown under the sharp one.
  useEffect(() => {
    const canvas = overviewRef.current;
    if (!canvas) return;
    const scale = Math.min(2, OVERVIEW_SIZE / Math.max(page.width, page.height));
    const viewport = pdfPage.getViewport({ scale });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const task = pdfPage.render({ canvas, viewport });
    task.promise.then(
      () => setOverviewScale(scale),
      () => undefined,
    );
    return () => task.cancel();
  }, [pdfPage, page.width, page.height]);

  // Sharp render of the visible area, once the view stops changing.
  useEffect(() => {
    const target = detailRef.current;
    if (!target || width === 0 || height === 0) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const dpr = window.devicePixelRatio || 1;
      const offscreen = document.createElement("canvas");
      offscreen.width = Math.ceil(width * dpr);
      offscreen.height = Math.ceil(height * dpr);
      const deviceMatrix = multiply([dpr, 0, 0, dpr, 0, 0], matrix);
      task = pdfPage.render({
        canvas: offscreen,
        viewport: pdfPage.getViewport({ scale: 1 }),
        transform: [...deviceMatrix],
      });
      task.promise.then(
        () => {
          if (cancelled) return;
          target.width = offscreen.width;
          target.height = offscreen.height;
          const ctx = target.getContext("2d");
          if (!ctx) return;
          // pdf.js paints the whole canvas white: keep only the page area.
          const corners = [
            { x: 0, y: 0 },
            { x: page.width, y: 0 },
            { x: page.width, y: page.height },
            { x: 0, y: page.height },
          ].map((p) => apply(deviceMatrix, p));
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(corners[0].x, corners[0].y);
          for (const c of corners.slice(1)) ctx.lineTo(c.x, c.y);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(offscreen, 0, 0);
          ctx.restore();
          // The new pixels and the CSS that places them must reach the same frame: waiting
          // for React to restyle the canvas shows one frame of the new render still
          // stretched like the previous one.
          target.style.transform = cssMatrix(multiply(matrix, invert(matrix)));
          target.style.width = `${width}px`;
          target.style.height = `${height}px`;
          setRendered({ matrix, width, height });
        },
        () => undefined,
      );
    }, DETAIL_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      task?.cancel();
    };
  }, [pdfPage, matrix, width, height, page.width, page.height]);

  // Until the next sharp render, stretch the last one to follow the view.
  const detailTransform = rendered ? cssMatrix(multiply(matrix, invert(rendered.matrix))) : "none";
  return (
    <>
      <canvas
        ref={overviewRef}
        style={{
          ...layerStyle(`${cssMatrix(matrix)} scale(${overviewScale ? 1 / overviewScale : 0})`),
          background: "#fff",
        }}
      />
      <canvas
        ref={detailRef}
        data-testid="plan-detail"
        style={{
          ...layerStyle(detailTransform),
          width: rendered ? rendered.width : 0,
          height: rendered ? rendered.height : 0,
        }}
      />
    </>
  );
}
