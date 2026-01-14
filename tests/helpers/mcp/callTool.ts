import { peTools } from "../../../src/mcp/peTools.js";
import type { ToolContext } from "../../../src/mcp/types.js";

export const callTool = async <TOutput>(
  name: string,
  input: unknown,
  context: ToolContext
): Promise<TOutput> => {
  const handler = peTools[name];
  if (!handler) {
    throw new Error(`Unknown tool: ${name}`);
  }

  return (await handler(input, context)) as TOutput;
};
