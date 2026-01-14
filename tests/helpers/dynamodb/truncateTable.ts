import { BatchWriteCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

type Key = {
  PK: string;
  SK: string;
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

export const truncateTable = async (client: DynamoDBDocumentClient, tableName: string) => {
  let lastKey: Key | undefined;

  do {
    const scan = await client.send(
      new ScanCommand({
        TableName: tableName,
        ProjectionExpression: "PK, SK",
        ExclusiveStartKey: lastKey
      })
    );

    const items = (scan.Items ?? []) as Key[];
    for (const batch of chunk(items, 25)) {
      await client.send(
        new BatchWriteCommand({
          RequestItems: {
            [tableName]: batch.map((item) => ({
              DeleteRequest: {
                Key: {
                  PK: item.PK,
                  SK: item.SK
                }
              }
            }))
          }
        })
      );
    }

    lastKey = scan.LastEvaluatedKey as Key | undefined;
  } while (lastKey);
};
