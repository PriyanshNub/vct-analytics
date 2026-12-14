import { readFile } from "node:fs/promises";
import path from "node:path";

// Satori (the renderer behind next/og's ImageResponse) needs raw font
// bytes — it doesn't use next/font or system fonts. Cached in module
// scope so repeated card requests don't re-read from disk every time.
let cachedFonts: { name: string; data: Buffer; weight: 400 | 700; style: "normal" }[] | null = null;

export async function loadCardFonts() {
  if (cachedFonts) return cachedFonts;
  const dir = path.join(process.cwd(), "src/assets/fonts");
  const [regular, bold] = await Promise.all([
    readFile(path.join(dir, "Inter-Regular.woff")),
    readFile(path.join(dir, "Inter-Bold.woff")),
  ]);
  cachedFonts = [
    { name: "Inter", data: regular, weight: 400, style: "normal" },
    { name: "Inter", data: bold, weight: 700, style: "normal" },
  ];
  return cachedFonts;
}
