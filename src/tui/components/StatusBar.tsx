import React from "react";
import { Box, Text } from "ink";

export type StatusBarData = {
  profileName: string;
  dynamoEndpoint: string;
  cacheStatus: "on" | "off";
  llmMode: "mock" | "real";
};

const truthyValues = new Set(["1", "true", "yes", "on", "enabled"]);

const normalizeEnvValue = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
};

const resolveProfileName = (): string => {
  return (
    normalizeEnvValue(process.env.PE_PROFILE) ??
    normalizeEnvValue(process.env.AWS_PROFILE) ??
    "default"
  );
};

const resolveDynamoEndpoint = (): string => {
  return normalizeEnvValue(process.env.DYNAMODB_ENDPOINT) ?? "not set";
};

const resolveCacheStatus = (): "on" | "off" => {
  const raw =
    normalizeEnvValue(process.env.PE_CACHE_ENABLED) ?? normalizeEnvValue(process.env.PE_CACHE);
  if (!raw) {
    return "off";
  }

  return truthyValues.has(raw.toLowerCase()) ? "on" : "off";
};

const resolveLlmMode = (): "mock" | "real" => {
  const provider = normalizeEnvValue(process.env.PE_LLM_PROVIDER);
  if (!provider || provider.toLowerCase() === "mock") {
    return "mock";
  }

  return "real";
};

export const resolveStatusBarData = (): StatusBarData => ({
  profileName: resolveProfileName(),
  dynamoEndpoint: resolveDynamoEndpoint(),
  cacheStatus: resolveCacheStatus(),
  llmMode: resolveLlmMode()
});

export const StatusBar: React.FC<{ status?: StatusBarData }> = ({ status }) => {
  const resolved = status ?? resolveStatusBarData();

  return (
    <Box marginTop={1}>
      <Text dimColor>
        Profile: {resolved.profileName} | DynamoDB: {resolved.dynamoEndpoint} | Cache:{" "}
        {resolved.cacheStatus} | LLM: {resolved.llmMode}
      </Text>
    </Box>
  );
};
