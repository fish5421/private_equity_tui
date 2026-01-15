import { render as inkRender } from "ink";
import { PassThrough } from "node:stream";
import type { ReactElement } from "react";
import { afterEach } from "vitest";

const stripAnsi = (value: string) => value.replace(/\u001b\[[0-9;]*m/g, "");

export type RenderOptions = {
  width?: number;
  height?: number;
};

const normalizeOutput = (output: string) => stripAnsi(output).trimEnd();

class OutputStream extends PassThrough {
  declare columns: number;
  declare rows: number;
  frames: string[] = [];
  private lastFrameValue: string | undefined;

  constructor(width = 100, height = 24) {
    super();
    this.columns = width;
    this.rows = height;
    this.on("data", (chunk) => {
      const text = chunk.toString();
      this.frames.push(text);
      this.lastFrameValue = text;
    });
  }

  lastFrame = () => this.lastFrameValue;
}

class InputStream extends PassThrough {
  isTTY = true;

  setRawMode() {
    // no-op
  }

  ref() {
    // no-op
  }

  unref() {
    // no-op
  }
}

export const renderInk = (ui: ReactElement, options: RenderOptions = {}) => {
  const stdout = new OutputStream(options.width ?? 100, options.height ?? 24);
  const stderr = new OutputStream();
  const stdin = new InputStream();
  const instance = inkRender(ui, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: stderr as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false
  });

  afterEach(() => {
    instance.unmount();
  });

  return {
    ...instance,
    stdout,
    stderr,
    stdin,
    frames: stdout.frames,
    lastFrame: () => stdout.lastFrame(),
    getOutput: () => normalizeOutput(stdout.lastFrame() ?? "")
  };
};
