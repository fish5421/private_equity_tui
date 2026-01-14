const ensureEnv = (key: string, value: string) => {
  if (!process.env[key]) {
    process.env[key] = value;
  }
};

ensureEnv("NODE_ENV", "test");
ensureEnv("AWS_REGION", "us-east-1");
ensureEnv("AWS_ACCESS_KEY_ID", "test");
ensureEnv("AWS_SECRET_ACCESS_KEY", "test");
ensureEnv("DYNAMODB_ENDPOINT", "http://localhost:8000");
ensureEnv("DYNAMODB_TABLE_NAME", "microacquire-listings-test");
ensureEnv("TASKS_TABLE_NAME", "micro-pe-tasks-test");
ensureEnv("TYPE_INDEX_NAME", "GSI1");
