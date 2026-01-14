import { getConfigValue } from "../services/config/store.js";

export type OutputMode = "json" | "table" | "text";

export type CliOutputOptions = {
  json?: boolean;
  output?: string;
};

const OUTPUT_MODES: OutputMode[] = ["json", "table", "text"];

const normalizeOutputMode = (value: unknown): OutputMode | null => {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return OUTPUT_MODES.includes(normalized as OutputMode) ? (normalized as OutputMode) : null;
};

export const resolveOutputMode = async (options: CliOutputOptions): Promise<OutputMode> => {
  if (options.json) {
    return "json";
  }

  if (options.output) {
    const mode = normalizeOutputMode(options.output);
    if (!mode) {
      throw new Error(`Unsupported output mode: ${options.output}`);
    }
    return mode;
  }

  const configMode = normalizeOutputMode(await getConfigValue("output.mode"));
  return configMode ?? "text";
};

type Align = "left" | "right";

export type TableColumn<T> = {
  key: keyof T | string;
  header: string;
  align?: Align;
  format?: (value: unknown, row: T) => string;
};

export type TableFormat<T> = {
  columns: Array<TableColumn<T>>;
};

export type OutputFormat<T> = {
  json?: (data: T) => unknown;
  text?: (data: T) => string;
  table?: TableFormat<T>;
};

const toInlineString = (value: unknown): string => {
  if (value === null || typeof value === "undefined") {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  const serialized = JSON.stringify(value);
  return typeof serialized === "string" ? serialized : String(value);
};

const sanitizeCell = (value: string): string => value.replace(/\r?\n/g, " ");

const padCell = (value: string, width: number, align: Align): string => {
  if (align === "right") {
    return value.padStart(width, " ");
  }
  return value.padEnd(width, " ");
};

const rowsFromData = <T>(data: T | T[]): T[] => (Array.isArray(data) ? data : [data]);

export const renderTable = <T>(data: T | T[], format: TableFormat<T>): string => {
  const rows = rowsFromData(data);
  if (format.columns.length === 0) {
    return "";
  }

  const headers = format.columns.map((column) => column.header);
  const cellRows = rows.map((row) =>
    format.columns.map((column) => {
      const rawValue = (row as Record<string, unknown>)[column.key as string];
      const formatted = column.format ? column.format(rawValue, row) : toInlineString(rawValue);
      return sanitizeCell(formatted);
    })
  );

  const widths = format.columns.map((_, columnIndex) => {
    const headerWidth = headers[columnIndex]?.length ?? 0;
    const cellWidth = Math.max(...cellRows.map((row) => row[columnIndex]?.length ?? 0), 0);
    return Math.max(headerWidth, cellWidth);
  });

  const buildLine = (cells: string[]): string =>
    cells
      .map((cell, index) => {
        const column = format.columns[index];
        const align = column.align ?? "left";
        return padCell(cell, widths[index], align);
      })
      .join("  ");

  const headerLine = buildLine(headers);
  const dividerLine = buildLine(widths.map((width) => "-".repeat(width)));
  const dataLines = cellRows.map((row) => buildLine(row));

  return [headerLine, dividerLine, ...dataLines].join("\n");
};

const formatDefaultText = (data: unknown): string => {
  if (typeof data === "string") {
    return data;
  }
  const serialized = JSON.stringify(data, null, 2);
  return typeof serialized === "string" ? serialized : "";
};

export const formatOutput = <T>(data: T, mode: OutputMode, format: OutputFormat<T>): string => {
  switch (mode) {
    case "json": {
      const value = format.json ? format.json(data) : data;
      const serialized = JSON.stringify(value, null, 2);
      return serialized ?? "null";
    }
    case "table": {
      if (!format.table) {
        throw new Error("Table output requested but no table format provided.");
      }
      return renderTable(data, format.table);
    }
    case "text":
    default: {
      return format.text ? format.text(data) : formatDefaultText(data);
    }
  }
};
