import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

export const createTestDynamoClient = (): DynamoDBDocumentClient => {
  const client = new DynamoDBClient({
    region: process.env.AWS_REGION ?? "us-east-1",
    endpoint: process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000",
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test"
    }
  });

  return DynamoDBDocumentClient.from(client, {
    marshallOptions: {
      removeUndefinedValues: true
    }
  });
};
