import React from "react";
import { render } from "ink";
import { TuiApp } from "./App.js";

export const runTui = async (): Promise<void> => {
  const { waitUntilExit } = render(<TuiApp />);
  await waitUntilExit();
};
