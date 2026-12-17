/**
 * Generates the plans used by the end-to-end tests:
 * - plan-1-100.pdf: two A4 pages drawn at 1:100. Page 1 holds a 100 x 50 mm rectangle
 *   (10 x 5 m real) whose top-left corner is 50 mm from the left and top edges.
 * - plan.bmp: 400 x 300 px image with a 200 x 100 px black rectangle at (100, 100).
 */
import { writeFileSync } from "node:fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

const MM = 72 / 25.4;
const out = new URL("../tests/fixtures/", import.meta.url);

const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
for (const label of ["Rez-de-chaussée", "Étage"]) {
  const page = pdf.addPage([210 * MM, 297 * MM]);
  const h = page.getHeight();
  page.drawText(`${label} - échelle 1:100`, { x: 20 * MM, y: h - 20 * MM, size: 14, font });
  page.drawRectangle({
    x: 50 * MM,
    y: h - 100 * MM,
    width: 100 * MM,
    height: 50 * MM,
    borderColor: rgb(0, 0, 0),
    borderWidth: 2,
  });
  page.drawLine({
    start: { x: 50 * MM, y: h - 120 * MM },
    end: { x: 150 * MM, y: h - 120 * MM },
    thickness: 1,
  });
  page.drawText("10 m", { x: 95 * MM, y: h - 126 * MM, size: 10, font });
}
writeFileSync(new URL("plan-1-100.pdf", out), await pdf.save());

const width = 400;
const height = 300;
const rowSize = Math.ceil((width * 3) / 4) * 4;
const bmp = Buffer.alloc(54 + rowSize * height);
bmp.write("BM", 0);
bmp.writeUInt32LE(bmp.length, 2);
bmp.writeUInt32LE(54, 10);
bmp.writeUInt32LE(40, 14);
bmp.writeInt32LE(width, 18);
bmp.writeInt32LE(-height, 22);
bmp.writeUInt16LE(1, 26);
bmp.writeUInt16LE(24, 28);
bmp.writeUInt32LE(rowSize * height, 34);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const inRect = x >= 100 && x < 300 && y >= 100 && y < 200;
    const onEdge = inRect && (x < 103 || x >= 297 || y < 103 || y >= 197);
    const v = onEdge ? 0 : 255;
    const offset = 54 + y * rowSize + x * 3;
    bmp[offset] = v;
    bmp[offset + 1] = v;
    bmp[offset + 2] = v;
  }
}
writeFileSync(new URL("plan.bmp", out), bmp);
console.log("fixtures written");
