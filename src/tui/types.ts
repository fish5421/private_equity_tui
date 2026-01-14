export type ToolClient = {
  callTool<TOutput = unknown>(name: string, input: unknown): Promise<TOutput>;
};
