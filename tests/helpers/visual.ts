import { promises as fs } from "node:fs";
import { dirname } from "node:path";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

const stripAnsi = (value: string) => value.replace(/\u001b\[[0-9;]*m/g, "");

const normalizeFrame = (frame: string, width: number, height: number): string[] => {
  const lines = stripAnsi(frame).split("\n");
  const normalized: string[] = [];

  for (let row = 0; row < height; row += 1) {
    const line = lines[row] ?? "";
    normalized.push(line.padEnd(width, " ").slice(0, width));
  }

  return normalized;
};

const charToPixel = (char: string): number => {
  if (char === " ") {
    return 255;
  }
  const code = char.charCodeAt(0);
  return Number.isFinite(code) ? code % 256 : 0;
};

export const renderFrameToPng = (frame: string, width: number, height: number): PNG => {
  const grid = normalizeFrame(frame, width, height);
  const png = new PNG({ width, height });

  for (let y = 0; y < height; y += 1) {
    const line = grid[y] ?? "";
    for (let x = 0; x < width; x += 1) {
      const value = charToPixel(line[x] ?? " ");
      const idx = (width * y + x) << 2;
      png.data[idx] = value;
      png.data[idx + 1] = value;
      png.data[idx + 2] = value;
      png.data[idx + 3] = 255;
    }
  }

  return png;
};

export const readPng = async (path: string): Promise<PNG> => {
  const raw = await fs.readFile(path);
  return PNG.sync.read(raw);
};

export const writePng = async (path: string, png: PNG): Promise<void> => {
  await fs.mkdir(dirname(path), { recursive: true });
  const buffer = PNG.sync.write(png);
  await fs.writeFile(path, buffer);
};

export const diffPng = (baseline: PNG, current: PNG): { diff: PNG; diffPixels: number } => {
  if (baseline.width !== current.width || baseline.height !== current.height) {
    throw new Error(
      `Baseline size ${baseline.width}x${baseline.height} does not match current ${current.width}x${current.height}`
    );
  }
  const diff = new PNG({ width: baseline.width, height: baseline.height });
  const diffPixels = pixelmatch(
    baseline.data,
    current.data,
    diff.data,
    baseline.width,
    baseline.height,
    { threshold: 0.1 }
  );
  return { diff, diffPixels };
};
