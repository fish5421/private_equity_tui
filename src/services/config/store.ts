import { promises as fs } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

export type ConfigRecord = Record<string, unknown>;

const CONFIG_DIR_NAME = "pe";
const CONFIG_FILE_NAME = "config.json";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isErrnoException = (error: unknown): error is NodeJS.ErrnoException =>
  typeof error === "object" && error !== null && "code" in error;

export const resolveConfigDir = (): string => {
  const xdgConfigHome = process.env.XDG_CONFIG_HOME;
  if (xdgConfigHome && xdgConfigHome.trim().length > 0) {
    return resolve(xdgConfigHome, CONFIG_DIR_NAME);
  }
  return resolve(homedir(), `.${CONFIG_DIR_NAME}`);
};

export const resolveConfigPath = (): string =>
  resolve(resolveConfigDir(), CONFIG_FILE_NAME);

export const loadConfig = async (): Promise<ConfigRecord> => {
  const filePath = resolveConfigPath();
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : {};
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return {};
    }
    throw new Error(
      `Failed to read config at ${filePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};

export const saveConfig = async (config: ConfigRecord): Promise<void> => {
  const dirPath = resolveConfigDir();
  const filePath = resolveConfigPath();
  await fs.mkdir(dirPath, { recursive: true });
  const raw = JSON.stringify(config, null, 2);
  await fs.writeFile(filePath, `${raw}\n`, "utf-8");
};

export const setConfigValue = async (keyPath: string, value: string): Promise<void> => {
  const trimmed = keyPath.trim();
  if (!trimmed) {
    throw new Error("Config key must be provided.");
  }

  const segments = trimmed.split(".").filter(Boolean);
  if (segments.length === 0) {
    throw new Error("Config key must include at least one segment.");
  }

  const config = await loadConfig();
  let cursor: ConfigRecord = config;

  for (const segment of segments.slice(0, -1)) {
    const current = cursor[segment];
    if (!isPlainObject(current)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as ConfigRecord;
  }

  cursor[segments[segments.length - 1]] = value;
  await saveConfig(config);
};

export const getConfigValue = async (keyPath: string): Promise<unknown> => {
  const trimmed = keyPath.trim();
  if (!trimmed) {
    throw new Error("Config key must be provided.");
  }

  const segments = trimmed.split(".").filter(Boolean);
  if (segments.length === 0) {
    throw new Error("Config key must include at least one segment.");
  }

  const config = await loadConfig();
  let cursor: unknown = config;

  for (const segment of segments) {
    if (!isPlainObject(cursor) || !(segment in cursor)) {
      return undefined;
    }
    cursor = (cursor as ConfigRecord)[segment];
  }

  return cursor;
};
