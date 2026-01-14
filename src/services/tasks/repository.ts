import type { CreateTaskInput, Task, UpdateTaskInput } from "./types.js";

export interface TasksRepository {
  createTask(input: CreateTaskInput): Promise<Task>;
  updateTask(input: UpdateTaskInput): Promise<Task>;
  listTasks(): Promise<Task[]>;
  getTask(id: string): Promise<Task | null>;
}
