import React from "react";
import { Box, Text } from "ink";
import type { Task } from "../../services/tasks/types.js";

const formatTaskLine = (task: Task): string => {
  const status = task.status === "done" ? "[x]" : "[ ]";
  const priority = task.priority.toUpperCase();
  const due = task.dueDate ? ` due ${task.dueDate}` : "";
  return `${status} ${priority} ${task.title}${due}`;
};

export const TaskList: React.FC<{ tasks: Task[] }> = ({ tasks }) => {
  if (tasks.length === 0) {
    return <Text dimColor>No tasks</Text>;
  }

  return (
    <Box flexDirection="column">
      {tasks.map((task) => (
        <Text key={task.id}>{formatTaskLine(task)}</Text>
      ))}
    </Box>
  );
};
