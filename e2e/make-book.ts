import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * An invented storybook PDF shaped like the digital editions: a square cover, two-page spreads,
 * a square back cover (12 in = 864 pt). Soft shapes and a line of text per page; no real content.
 * `night` makes that spread a night-time scene: a dark sky and a moon. `tall` makes every page 2:3.
 */
export async function makeBook(title: string, spreads: number, hue: [number, number, number], { night, tall }: { night?: number; tall?: boolean } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const italic = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const S = 864;
  const H = tall ? S * 1.5 : S;
  const paper = rgb(0.98, 0.96, 0.92);
  const [r, g, b] = hue;
  const wash = (o: number) => rgb(r + (1 - r) * o, g + (1 - g) * o, b + (1 - b) * o);

  const cover = pdf.addPage([S, H]);
  cover.drawRectangle({ x: 0, y: 0, width: S, height: H, color: paper });
  cover.drawEllipse({ x: S / 2, y: H * 0.38, xScale: 260, yScale: 200, color: wash(0.55) });
  cover.drawEllipse({ x: S * 0.62, y: H * 0.34, xScale: 140, yScale: 120, color: wash(0.3) });
  cover.drawText(title, { x: 70, y: H - 150, size: 58, font: serif, color: rgb(0.23, 0.16, 0.12) });
  cover.drawText('an invented story for testing', { x: 72, y: H - 200, size: 24, font: italic, color: rgb(0.4, 0.32, 0.26) });

  for (let i = 1; i <= spreads; i++) {
    const p = pdf.addPage([S * 2, H]);
    if (i === night) {
      const moonlight = rgb(0.86, 0.84, 0.74);
      p.drawRectangle({ x: 0, y: 0, width: S * 2, height: H, color: rgb(0.07, 0.08, 0.16) });
      p.drawCircle({ x: S * 1.5, y: H * 0.72, size: 70, color: moonlight });
      p.drawText(`Page ${2 * i - 1}`, { x: 80, y: 90, size: 30, font: italic, color: moonlight });
      p.drawText(`Page ${2 * i}`, { x: S * 2 - 190, y: 90, size: 30, font: italic, color: moonlight });
      p.drawText(`On spread ${i}, it was night, and very quiet.`, { x: 80, y: H - 120, size: 32, font: serif, color: moonlight });
      continue;
    }
    p.drawRectangle({ x: 0, y: 0, width: S * 2, height: H, color: paper });
    p.drawEllipse({ x: S * (0.6 + 0.1 * (i % 3)), y: H * 0.45, xScale: 360, yScale: 230, color: wash(0.6) });
    p.drawEllipse({ x: S * (1.3 - 0.08 * (i % 2)), y: H * 0.4, xScale: 200, yScale: 160, color: wash(0.35) });
    p.drawText(`Page ${2 * i - 1}`, { x: 80, y: 90, size: 30, font: italic, color: rgb(0.35, 0.28, 0.22) });
    p.drawText(`Page ${2 * i}`, { x: S * 2 - 190, y: 90, size: 30, font: italic, color: rgb(0.35, 0.28, 0.22) });
    p.drawText(`Once, on spread ${i}, something small and good happened.`, { x: 80, y: H - 120, size: 32, font: serif, color: rgb(0.23, 0.16, 0.12) });
  }

  const back = pdf.addPage([S, H]);
  back.drawRectangle({ x: 0, y: 0, width: S, height: H, color: wash(0.75) });
  back.drawText('The end', { x: S / 2 - 70, y: H / 2, size: 44, font: italic, color: rgb(0.3, 0.22, 0.16) });
  return pdf.save();
}
