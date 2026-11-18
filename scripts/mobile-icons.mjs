import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Raster build assets derived from the existing heart/pulse identity, not a redesign.
const directory = new URL("../apps/mobile/assets/", import.meta.url);
const svg = await readFile(new URL("icon.svg", directory), "utf8");
await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL("icon.png", directory)));
const foreground = svg.replace(/\s*<path id="background"[^>]*\/>/, "");
await sharp(Buffer.from(foreground)).png().toFile(fileURLToPath(new URL("adaptive-icon.png", directory)));
