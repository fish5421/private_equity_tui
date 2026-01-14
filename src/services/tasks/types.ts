import type { TaskPriority } from "../../tasks/priority.js";

export type TaskStatus = "open" | "done";

export type Task = {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateTaskInput = {
  title: string;
  priority?: TaskPriority;
  dueDate?: string | null;
};

export type UpdateTaskInput = {
  id: string;
  title?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  dueDate?: string | null;
};
