import React, { useCallback, useMemo, useRef, useState } from "react";
import { Box, Text, useInput } from "ink";
import { createAgentClient } from "../../services/agent/agentClient.js";
import type {
  AgentCommandResult,
  AgentConfirmationRequest
} from "../../services/agent/types.js";
import type { AgentClient } from "../types.js";

export type AgentScreenProps = {
  agentClient?: AgentClient;
};

type ConfirmResolver = ((approved: boolean) => void) | null;

type PromptState = {
  prompt: string;
  plan: string[];
  commandResults: AgentCommandResult[];
  answer: string;
};

const defaultAgentClient = createAgentClient();

const formatRawJson = (value: unknown): string => {
  if (typeof value === "undefined") {
    return "";
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return "";
  }
};

const formatInput = (input: unknown): string => {
  if (typeof input === "undefined") {
    return "";
  }
  try {
    const serialized = JSON.stringify(input);
    if (serialized.length > 120) {
      return `${serialized.slice(0, 117)}...`;
    }
    return serialized;
  } catch {
    return "";
  }
};

const formatCommandLine = (result: AgentCommandResult): string => {
  const input = formatInput(result.command.input);
  const suffix = input ? ` ${input}` : "";
  return `[${result.status}] ${result.command.tool}${suffix}`;
};

const formatConfirmPrompt = (request: AgentConfirmationRequest): string => {
  const input = formatInput(request.command.input);
  const suffix = input ? ` ${input}` : "";
  return `Confirm ${request.tool.name}${suffix}? (y/n)`;
};

const buildPromptState = (value: PromptState | null): PromptState => {
  if (value) {
    return value;
  }
  return {
    prompt: "",
    plan: [],
    commandResults: [],
    answer: ""
  };
};

export const AgentScreen: React.FC<AgentScreenProps> = ({
  agentClient = defaultAgentClient
}) => {
  const [inputBuffer, setInputBuffer] = useState("");
  const inputBufferRef = useRef("");
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCommandTrace, setShowCommandTrace] = useState(true);
  const [showRawJson, setShowRawJson] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<AgentConfirmationRequest | null>(
    null
  );
  const confirmResolverRef = useRef<ConfirmResolver>(null);
  const [promptState, setPromptState] = useState<PromptState | null>(null);

  const handleConfirm = useCallback(async (request: AgentConfirmationRequest) => {
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmRequest(request);
    });
  }, []);

  const updateInputBuffer = useCallback((updater: string | ((prev: string) => string)) => {
    const next =
      typeof updater === "function" ? updater(inputBufferRef.current) : updater;
    inputBufferRef.current = next;
    setInputBuffer(next);
  }, []);

  const runPrompt = useCallback(
    async (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed) {
        return;
      }

      setIsRunning(true);
      setError(null);
      setShowRawJson(false);
      setPromptState({ prompt: trimmed, plan: [], commandResults: [], answer: "" });
      updateInputBuffer("");

      try {
        const result = await agentClient.runAgent(trimmed, { confirm: handleConfirm });
        setPromptState({
          prompt: result.prompt,
          plan: result.plan,
          commandResults: result.commandResults,
          answer: result.answer
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Agent request failed");
      } finally {
        setIsRunning(false);
      }
    },
    [agentClient, handleConfirm, updateInputBuffer]
  );

  const hasCommandResults = (promptState?.commandResults.length ?? 0) > 0;

  useInput((input, key) => {
    if (confirmRequest) {
      if (input.toLowerCase() === "y") {
        confirmResolverRef.current?.(true);
        confirmResolverRef.current = null;
        setConfirmRequest(null);
      } else if (input.toLowerCase() === "n") {
        confirmResolverRef.current?.(false);
        confirmResolverRef.current = null;
        setConfirmRequest(null);
      }
      return;
    }

    if (isRunning) {
      return;
    }

    if (!inputBufferRef.current && hasCommandResults) {
      if (input === "c") {
        setShowCommandTrace((prev) => !prev);
        return;
      }

      if (input === "x") {
        setShowRawJson((prev) => !prev);
        return;
      }
    }

    if (input.includes("\n") || input.includes("\r")) {
      const normalized = input.replace(/\r/g, "\n");
      const [text] = normalized.split("\n");
      const nextBuffer = text ? `${inputBufferRef.current}${text}` : inputBufferRef.current;
      if (text) {
        updateInputBuffer(nextBuffer);
      }
      void runPrompt(nextBuffer);
      return;
    }

    if (key.return) {
      void runPrompt(inputBufferRef.current);
      return;
    }

    if (key.backspace || key.delete) {
      updateInputBuffer((prev) => prev.slice(0, -1));
      return;
    }

    if (input) {
      updateInputBuffer((prev) => prev + input);
    }
  });

  const activePrompt = useMemo(() => buildPromptState(promptState), [promptState]);
  const lastCommandResult = useMemo(() => {
    if (activePrompt.commandResults.length === 0) {
      return null;
    }
    return activePrompt.commandResults[activePrompt.commandResults.length - 1];
  }, [activePrompt.commandResults]);
  const rawJson = useMemo(
    () => (lastCommandResult ? formatRawJson(lastCommandResult) : ""),
    [lastCommandResult]
  );

  const statusLine = useMemo(() => {
    if (confirmRequest) {
      return "Awaiting confirmation";
    }
    return isRunning ? "Running..." : "Ready";
  }, [confirmRequest, isRunning]);

  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>Agent</Text>
      <Text dimColor>Status: {statusLine}</Text>
      {activePrompt.prompt ? (
        <Text>Prompt: {activePrompt.prompt}</Text>
      ) : (
        <Text dimColor>Type a request and press Enter.</Text>
      )}
      {error ? <Text color="red">Error: {error}</Text> : null}
      {activePrompt.plan.length > 0 ? (
        <Box flexDirection="column" marginTop={1}>
          <Text>Plan</Text>
          {activePrompt.plan.map((line, index) => (
            <Text key={`${line}-${index}`}>- {line}</Text>
          ))}
        </Box>
      ) : null}
      {activePrompt.commandResults.length > 0 ? (
        <Box flexDirection="column" marginTop={1}>
          <Text>{showCommandTrace ? "Command Trace" : "Command Trace (collapsed)"}</Text>
          {showCommandTrace
            ? activePrompt.commandResults.map((result, index) => (
                <Box flexDirection="column" key={`${result.command.tool}-${index}`}>
                  <Text>{formatCommandLine(result)}</Text>
                  {result.status === "error" && result.error ? (
                    <Text color="red">Error: {result.error}</Text>
                  ) : null}
                </Box>
              ))
            : null}
        </Box>
      ) : null}
      {showRawJson && rawJson ? (
        <Box flexDirection="column" marginTop={1}>
          <Text>Raw JSON (last command)</Text>
          <Text>{rawJson}</Text>
        </Box>
      ) : null}
      {activePrompt.answer ? (
        <Box marginTop={1}>
          <Text>Answer: {activePrompt.answer}</Text>
        </Box>
      ) : null}
      <Box marginTop={1}>
        {confirmRequest ? (
          <Text color="yellow">{formatConfirmPrompt(confirmRequest)}</Text>
        ) : (
          <Text>{`> ${inputBuffer}`}</Text>
        )}
      </Box>
      <Text dimColor>
        Press Enter to send. Press c to toggle command trace. Press x to toggle raw JSON.
        Press q to quit.
      </Text>
    </Box>
  );
};
