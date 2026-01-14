import { createTestTables } from "../../scripts/test/createTestTables.js";

export default async function globalSetup() {
  await createTestTables();
}
