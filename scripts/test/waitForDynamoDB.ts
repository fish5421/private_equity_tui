import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";

interface WaitOptions {
  endpoint?: string;
  maxRetries?: number;
  retryDelayMs?: number;
}

const DEFAULT_OPTIONS: Required<WaitOptions> = {
  endpoint: "http://localhost:8000",
  maxRetries: 30,
  retryDelayMs: 1000,
};

export async function waitForDynamoDB(options?: WaitOptions): Promise<boolean> {
  const config = { ...DEFAULT_OPTIONS, ...options };

  const client = new DynamoDBClient({
    endpoint: config.endpoint,
    region: "us-east-1",
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
  });

  for (let attempt = 1; attempt <= config.maxRetries; attempt++) {
    try {
      await client.send(new ListTablesCommand({}));
      return true;
    } catch {
      if (attempt === config.maxRetries) {
        throw new Error(`DynamoDB not ready after ${config.maxRetries} attempts`);
      }
      await sleep(config.retryDelayMs);
    }
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
