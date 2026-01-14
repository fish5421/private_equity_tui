import React from "react";
import { describe, expect, it } from "vitest";
import { TaskScreen } from "../../src/tui/screens/TaskScreen.js";
import type { ToolClient } from "../../src/tui/types.js";
import { taskFactory, resetTaskFactory } from "../factories/taskFactory.js";
import { renderInk } from "../helpers/ink/render.js";
import { waitFor } from "../helpers/time.js";

const createToolClient = (tasks: ReturnType<typeof taskFactory>[]): ToolClient => ({
  callTool: (async (name: string, _input: unknown) => {
    if (name === "tasks.list") {
      return { tasks };
    }
    throw new Error(`Unknown tool: ${name}`);
  }) as ToolClient["callTool"]
});

describe("TaskScreen", () => {
  it("renders tasks list", async () => {
    resetTaskFactory();
    const tasks = [
      taskFactory({ title: "Review pipeline", priority: "high", dueDate: "2026-02-01" }),
      taskFactory({ title: "Archive docs", priority: "low", status: "done" })
    ];

    const toolClient = createToolClient(tasks);
    const view = renderInk(<TaskScreen toolClient={toolClient} />);

    await waitFor(() => view.getOutput().includes("Ready"));
    expect(view.getOutput()).toMatchSnapshot();
  });

  it("toggles help on keypress", async () => {
    resetTaskFactory();
    const tasks = [
      taskFactory({ title: "Review pipeline", priority: "high", dueDate: "2026-02-01" }),
      taskFactory({ title: "Archive docs", priority: "low", status: "done" })
    ];

    const toolClient = createToolClient(tasks);
    const view = renderInk(<TaskScreen toolClient={toolClient} />);

    await waitFor(() => view.getOutput().includes("Ready"));
    view.stdin.write("h");

    await waitFor(() => view.getOutput().includes("Help:"));
    expect(view.getOutput()).toMatchSnapshot();
  });
});
