import React, { useMemo, useState } from "react";
import { Box, Text, useApp, useInput } from "ink";
import { StatusBar } from "./components/StatusBar.js";
import { AgentScreen } from "./screens/AgentScreen.js";
import { SourcingScreen } from "./screens/SourcingScreen.js";
import type { AgentClient, ListingsClient, PreferencesClient } from "./types.js";

type TabDefinition = {
  id: "sourcing" | "pipeline" | "analysis" | "reports" | "agent";
  label: string;
  shortcut: string;
  description: string;
};

const TAB_DEFINITIONS: TabDefinition[] = [
  {
    id: "sourcing",
    label: "Sourcing",
    shortcut: "1",
    description: "Sourcing workspace for new listings."
  },
  {
    id: "pipeline",
    label: "Pipeline",
    shortcut: "2",
    description: "Pipeline stages and status updates."
  },
  {
    id: "analysis",
    label: "Analysis",
    shortcut: "3",
    description: "Scenario analysis and underwriting tools."
  },
  {
    id: "reports",
    label: "Reports",
    shortcut: "4",
    description: "Memo and export workflows."
  },
  {
    id: "agent",
    label: "Agent",
    shortcut: "5",
    description: "Agent chat and command orchestration."
  }
];

const getTabByShortcut = (shortcut: string): TabDefinition | undefined =>
  TAB_DEFINITIONS.find((tab) => tab.shortcut === shortcut);

export type TuiAppProps = {
  listingsClient?: ListingsClient;
  preferencesClient?: PreferencesClient;
  agentClient?: AgentClient;
};

export const TuiApp: React.FC<TuiAppProps> = ({
  listingsClient,
  preferencesClient,
  agentClient
}) => {
  const { exit } = useApp();
  const [activeTabId, setActiveTabId] = useState<TabDefinition["id"]>(
    TAB_DEFINITIONS[0].id
  );

  useInput((input) => {
    if (input === "q") {
      exit();
      return;
    }

    const nextTab = getTabByShortcut(input);
    if (nextTab && nextTab.id !== activeTabId) {
      setActiveTabId(nextTab.id);
    }
  });

  const activeTab = useMemo(() => {
    return TAB_DEFINITIONS.find((tab) => tab.id === activeTabId) ?? TAB_DEFINITIONS[0];
  }, [activeTabId]);

  const tabContent = useMemo(() => {
    if (activeTabId === "sourcing") {
      return (
        <SourcingScreen listingsClient={listingsClient} preferencesClient={preferencesClient} />
      );
    }

    if (activeTabId === "agent") {
      return <AgentScreen agentClient={agentClient} />;
    }

    return (
      <Box marginTop={1}>
        <Text dimColor>Coming soon.</Text>
      </Box>
    );
  }, [activeTabId, listingsClient, preferencesClient, agentClient]);

  return (
    <Box flexDirection="column" padding={1}>
      <Box>
        {TAB_DEFINITIONS.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          return (
            <Box key={tab.id} marginRight={index === TAB_DEFINITIONS.length - 1 ? 0 : 2}>
              <Text color={isActive ? "green" : undefined} bold={isActive}>
                {tab.shortcut} {tab.label}
              </Text>
            </Box>
          );
        })}
      </Box>
      <Box flexDirection="column" marginTop={1}>
        <Text>{`Active: ${activeTab.label}`}</Text>
        <Text dimColor>{activeTab.description}</Text>
      </Box>
      {tabContent}
      <Text dimColor>Press 1-5 to switch tabs. Press q to quit.</Text>
      <StatusBar />
    </Box>
  );
};
