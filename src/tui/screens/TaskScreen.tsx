import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Box, Text, useInput } from "ink";
import { TaskList } from "../components/TaskList.js";
import { sortTasksByPriorityAndDueDate } from "../../tasks/sort.js";
import type { Task } from "../../services/tasks/types.js";
import type { ToolClient } from "../types.js";

export type TaskScreenProps = {
  toolClient: ToolClient;
};

type ToolResponse = {
  tasks: Task[];
};

export const TaskScreen: React.FC<TaskScreenProps> = ({ toolClient }) => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "refreshing">("loading");
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setStatus((prev) => (prev === "loading" ? "loading" : "refreshing"));
    setError(null);

    try {
      const response = (await toolClient.callTool("tasks.list", {})) as ToolResponse;
      setTasks(response.tasks ?? []);
      setStatus("ready");
    } catch (err) {
      setStatus("ready");
      setError(err instanceof Error ? err.message : "Failed to load tasks");
    }
  }, [toolClient]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  useInput((input) => {
    if (input === "h") {
      setShowHelp((prev) => !prev);
    }

    if (input === "r") {
      void loadTasks();
    }
  });

  const statusLine = useMemo(() => {
    if (status === "loading") {
      return "Loading tasks...";
    }

    if (status === "refreshing") {
      return "Refreshing...";
    }

    return "Ready";
  }, [status]);

  const sortedTasks = useMemo(() => sortTasksByPriorityAndDueDate(tasks), [tasks]);

  return (
    <Box flexDirection="column">
      <Text>Tasks ({tasks.length})</Text>
      <TaskList tasks={sortedTasks} />
      {error ? <Text color="red">Error: {error}</Text> : null}
      <Text dimColor>{statusLine}</Text>
      <Text dimColor>Press r to refresh | h for help</Text>
      {showHelp ? <Text dimColor>Help: r refresh, h toggle help</Text> : null}
    </Box>
  );
};
