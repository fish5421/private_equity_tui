import { GetCommand, PutCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "node:crypto";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { getDocumentClient } from "../dynamodb/client.js";
import type { Task, TaskStatus, CreateTaskInput, UpdateTaskInput } from "./types.js";
import type { TasksRepository } from "./repository.js";
import { isTaskPriority } from "../../tasks/priority.js";

const DEFAULT_TABLE_NAME = "micro-pe-tasks";

type TaskItem = {
  PK: string;
  SK: string;
  TaskID: string;
  Title: string;
  Priority: string;
  Status: TaskStatus;
  DueDate?: string | null;
  CreatedAt: string;
  UpdatedAt: string;
};

const toTask = (item: TaskItem): Task => ({
  id: item.TaskID,
  title: item.Title,
  priority: item.Priority as Task["priority"],
  status: item.Status,
  dueDate: item.DueDate ?? null,
  createdAt: item.CreatedAt,
  updatedAt: item.UpdatedAt
});

const toItem = (task: Task): TaskItem => ({
  PK: `TASK#${task.id}`,
  SK: `METADATA#${task.id}`,
  TaskID: task.id,
  Title: task.title,
  Priority: task.priority,
  Status: task.status,
  DueDate: task.dueDate ?? null,
  CreatedAt: task.createdAt,
  UpdatedAt: task.updatedAt
});

const buildUpdateExpression = (updates: Record<string, unknown>) => {
  const keys = Object.keys(updates);
  const setParts = keys.map((key) => `#${key} = :${key}`);
  const expressionNames: Record<string, string> = {};
  const expressionValues: Record<string, unknown> = {};

  for (const key of keys) {
    expressionNames[`#${key}`] = key;
    expressionValues[`:${key}`] = updates[key];
  }

  return {
    UpdateExpression: `SET ${setParts.join(", ")}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues
  };
};

export type DynamoTasksRepositoryOptions = {
  client?: DynamoDBDocumentClient;
  tableName?: string;
  now?: () => Date;
};

export class DynamoTasksRepository implements TasksRepository {
  private readonly client: DynamoDBDocumentClient;
  private readonly tableName: string;
  private readonly now: () => Date;

  constructor(options: DynamoTasksRepositoryOptions = {}) {
    this.client = options.client ?? getDocumentClient();
    this.tableName = options.tableName ?? process.env.TASKS_TABLE_NAME ?? DEFAULT_TABLE_NAME;
    this.now = options.now ?? (() => new Date());
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    if (!input.title) {
      throw new Error("Task title is required");
    }

    const priority = input.priority ?? "medium";
    if (!isTaskPriority(priority)) {
      throw new Error(`Invalid priority: ${priority}`);
    }

    const id = randomUUID();
    const timestamp = this.now().toISOString();
    const task: Task = {
      id,
      title: input.title,
      priority,
      status: "open",
      dueDate: input.dueDate ?? null,
      createdAt: timestamp,
      updatedAt: timestamp
    };

    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: toItem(task)
      })
    );

    return task;
  }

  async updateTask(input: UpdateTaskInput): Promise<Task> {
    if (!input.id) {
      throw new Error("Task id is required");
    }

    const updates: Record<string, unknown> = {
      UpdatedAt: this.now().toISOString()
    };

    if (input.title !== undefined) {
      updates.Title = input.title;
    }

    if (input.priority !== undefined) {
      if (!isTaskPriority(input.priority)) {
        throw new Error(`Invalid priority: ${input.priority}`);
      }
      updates.Priority = input.priority;
    }

    if (input.status !== undefined) {
      updates.Status = input.status;
    }

    if (input.dueDate !== undefined) {
      updates.DueDate = input.dueDate ?? null;
    }

    const updateExpression = buildUpdateExpression(updates);

    const response = await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `TASK#${input.id}`,
          SK: `METADATA#${input.id}`
        },
        ...updateExpression,
        ReturnValues: "ALL_NEW"
      })
    );

    if (!response.Attributes) {
      throw new Error(`Task not found: ${input.id}`);
    }

    return toTask(response.Attributes as TaskItem);
  }

  async listTasks(): Promise<Task[]> {
    const response = await this.client.send(
      new ScanCommand({
        TableName: this.tableName,
        FilterExpression: "begins_with(#pk, :pk)",
        ExpressionAttributeNames: {
          "#pk": "PK"
        },
        ExpressionAttributeValues: {
          ":pk": "TASK#"
        }
      })
    );

    const items = (response.Items ?? []) as TaskItem[];
    return items.map(toTask);
  }

  async getTask(id: string): Promise<Task | null> {
    const response = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `TASK#${id}`,
          SK: `METADATA#${id}`
        }
      })
    );

    if (!response.Item) {
      return null;
    }

    return toTask(response.Item as TaskItem);
  }
}
