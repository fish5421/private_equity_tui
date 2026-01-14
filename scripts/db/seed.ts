import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ResourceNotFoundException
} from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { pathToFileURL } from "node:url";

type ListingItem = {
  PK: string;
  SK: string;
  GSI1_PK: string;
  GSI1_SK: string;
  BusinessID: string;
  Title: string;
  Type: string;
  AskingPriceValue: number;
  TotalRevenueAnnual: number;
  AnnualProfit: number;
  DateListed: string;
  DateFounded: string;
};

type SeedCategory = {
  type: string;
  prefix: string;
  titles: string[];
  baseAsking: number;
  askingStep: number;
  baseRevenue: number;
  revenueStep: number;
  baseProfit: number;
  profitStep: number;
  foundedYear: number;
};

const region = process.env.AWS_REGION ?? "us-east-1";
const endpoint = process.env.DYNAMODB_ENDPOINT ?? "http://localhost:8000";
const listingsTableName = process.env.DYNAMODB_TABLE_NAME ?? "microacquire-listings";
const typeIndexName = process.env.TYPE_INDEX_NAME ?? "GSI1";

const client = new DynamoDBClient({
  region,
  endpoint,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test"
  }
});

const documentClient = DynamoDBDocumentClient.from(client, {
  marshallOptions: {
    removeUndefinedValues: true
  }
});

const waitForActive = async (tableName: string) => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const describe = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (describe.Table?.TableStatus === "ACTIVE") {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Timed out waiting for table to become ACTIVE: ${tableName}`);
};

const ensureTable = async (tableName: string) => {
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (err instanceof ResourceNotFoundException || name === "ResourceNotFoundException") {
      await client.send(
        new CreateTableCommand({
          TableName: tableName,
          AttributeDefinitions: [
            { AttributeName: "PK", AttributeType: "S" },
            { AttributeName: "SK", AttributeType: "S" },
            { AttributeName: "GSI1_PK", AttributeType: "S" },
            { AttributeName: "GSI1_SK", AttributeType: "S" }
          ],
          KeySchema: [
            { AttributeName: "PK", KeyType: "HASH" },
            { AttributeName: "SK", KeyType: "RANGE" }
          ],
          GlobalSecondaryIndexes: [
            {
              IndexName: typeIndexName,
              KeySchema: [
                { AttributeName: "GSI1_PK", KeyType: "HASH" },
                { AttributeName: "GSI1_SK", KeyType: "RANGE" }
              ],
              Projection: { ProjectionType: "ALL" },
              ProvisionedThroughput: {
                ReadCapacityUnits: 1,
                WriteCapacityUnits: 1
              }
            }
          ],
          ProvisionedThroughput: {
            ReadCapacityUnits: 1,
            WriteCapacityUnits: 1
          }
        })
      );
      await waitForActive(tableName);
      return;
    }

    throw err;
  }
};

const seedCategories: SeedCategory[] = [
  {
    type: "SaaS",
    prefix: "saas",
    titles: [
      "Recurring Revenue CRM",
      "DevOps Alerting Platform",
      "HR Onboarding Suite",
      "Construction Bid Manager",
      "Healthcare Scheduling SaaS",
      "Data Privacy Compliance Tool",
      "Freelancer Billing Portal",
      "Marketing Attribution SaaS",
      "Remote Team Directory"
    ],
    baseAsking: 350000,
    askingStep: 25000,
    baseRevenue: 180000,
    revenueStep: 22000,
    baseProfit: 70000,
    profitStep: 8000,
    foundedYear: 2014
  },
  {
    type: "eCommerce",
    prefix: "ecom",
    titles: [
      "DTC Pet Supplements",
      "Outdoor Gear Store",
      "Eco Friendly Cleaning Kits",
      "Premium Coffee Subscriptions",
      "Kids STEM Kits",
      "Home Fitness Accessories",
      "Sustainable Apparel Shop",
      "Artisan Snack Marketplace",
      "Vintage Decor Boutique"
    ],
    baseAsking: 220000,
    askingStep: 20000,
    baseRevenue: 320000,
    revenueStep: 30000,
    baseProfit: 50000,
    profitStep: 7000,
    foundedYear: 2012
  },
  {
    type: "Content",
    prefix: "content",
    titles: [
      "Niche Finance Newsletter",
      "Travel Deal Roundup",
      "B2B SaaS Podcast",
      "Health Coaching Blog",
      "Marketing Swipe File",
      "Creator Growth Community",
      "Investor Research Briefing",
      "Local Food Guide",
      "AI Tools Digest"
    ],
    baseAsking: 90000,
    askingStep: 12000,
    baseRevenue: 120000,
    revenueStep: 10000,
    baseProfit: 45000,
    profitStep: 4000,
    foundedYear: 2016
  }
];

const buildSeedListings = (): ListingItem[] => {
  const baseListedAt = new Date("2025-12-15T00:00:00Z");
  const listings: ListingItem[] = [];
  let globalIndex = 0;

  for (const category of seedCategories) {
    category.titles.forEach((title, index) => {
      const businessId = `${category.prefix}-${String(index + 1).padStart(3, "0")}`;
      const daysAgo = globalIndex * 6;
      const dateListed = new Date(baseListedAt.getTime() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
      const foundedYear = category.foundedYear + (index % 6);

      listings.push({
        PK: `BUSINESS#${businessId}`,
        SK: `METADATA#${businessId}`,
        GSI1_PK: `TYPE#${category.type}`,
        GSI1_SK: `BUSINESS#${businessId}`,
        BusinessID: businessId,
        Title: title,
        Type: category.type,
        AskingPriceValue: category.baseAsking + index * category.askingStep,
        TotalRevenueAnnual: category.baseRevenue + index * category.revenueStep,
        AnnualProfit: category.baseProfit + index * category.profitStep,
        DateListed: dateListed,
        DateFounded: `${foundedYear}-01-01T00:00:00Z`
      });

      globalIndex += 1;
    });
  }

  return listings;
};

export const seedListings = async () => {
  try {
    await ensureTable(listingsTableName);
    const listings = buildSeedListings();

    for (const listing of listings) {
      await documentClient.send(
        new PutCommand({
          TableName: listingsTableName,
          Item: listing
        })
      );
    }

    console.log(`Seeded ${listings.length} listings into ${listingsTableName}.`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("ECONNREFUSED") || message.includes("connect ECONNREFUSED")) {
      throw new Error("DynamoDB Local is not running. Start it with `pnpm db:local`.");
    }
    throw err;
  }
};

const isDirectRun =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  seedListings().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
