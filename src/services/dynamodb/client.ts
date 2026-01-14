import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

type DynamoClientOptions = {
  endpoint?: string;
  region?: string;
};

let documentClient: DynamoDBDocumentClient | undefined;

function resolveRegion(): string {
  return process.env.AWS_REGION ?? "us-east-1";
}

function resolveEndpoint(): string | undefined {
  return process.env.DYNAMODB_ENDPOINT;
}

function resolveCredentials() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID ?? "test";
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY ?? "test";
  return { accessKeyId, secretAccessKey };
}

export function createDynamoClient(options: DynamoClientOptions = {}): DynamoDBClient {
  const region = options.region ?? resolveRegion();
  const endpoint = options.endpoint ?? resolveEndpoint();
  const config = {
    region,
    credentials: resolveCredentials(),
    ...(endpoint ? { endpoint } : {})
  };

  return new DynamoDBClient(config);
}

export function getDocumentClient(): DynamoDBDocumentClient {
  if (!documentClient) {
    documentClient = DynamoDBDocumentClient.from(createDynamoClient(), {
      marshallOptions: {
        removeUndefinedValues: true
      }
    });
  }

  return documentClient;
}
