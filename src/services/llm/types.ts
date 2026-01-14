export type LlmRequest = {
  prompt: string;
};

export type LlmResponse = {
  id: string;
  model: string;
  content: string;
};

export type LlmFixture = LlmResponse & {
  prompt: string;
};

export interface LlmProvider {
  generate(request: LlmRequest): Promise<LlmResponse>;
}
