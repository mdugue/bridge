"use client";

import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import type { ReactNode } from "react";
import { cn } from "cn";

/**
 * The sidebar's three-way segmented control — Karte · Darstellung · Mehr.
 *
 * UI SDK's tabs (tablist, tab and tabpanel, arrow keys between them)
 * as a segmented control: a muted track, the selected tab a raised pill.
 */

export type SceneTabId = "erkunden" | "erweitert" | "szene";

const TABS: { id: SceneTabId; label: string }[] = [
  { id: "erkunden", label: "Karte" },
  { id: "szene", label: "Darstellung" },
  { id: "erweitert", label: "Mehr" },
];

export const SceneTabs = ({
  children,
  onValueChange,
  value,
}: {
  /** one <SceneTabPanel> per tab */
  children: ReactNode;
  onValueChange: (value: SceneTabId) => void;
  value: SceneTabId;
}) => (
  <Tabs
    className="flex min-h-0 flex-1 flex-col"
    onValueChange={(next) => {
      if (next) {
        onValueChange(next);
      }
    }}
    value={value}
  >
    <div className="px-3 pb-3">
      <TabsList
        aria-label="Bereiche der Einstellungen"
        className="grid grid-cols-3 gap-0.75 rounded-lg bg-muted p-0.75"
      >
        {TABS.map((tab) => (
          <TabsTab
            className={cn(
              "h-7.5 rounded-md font-medium text-muted-foreground text-xs transition-colors",
              "hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-1",
              "data-selected:bg-background data-selected:text-foreground data-selected:shadow-sm dark:data-selected:bg-foreground/12"
            )}
            key={tab.id}
            value={tab.id}
          >
            {tab.label}
          </TabsTab>
        ))}
      </TabsList>
    </div>
    {children}
  </Tabs>
);

/** One tab's content, scrolling on its own inside the sidebar. */
export const SceneTabPanel = ({
  children,
  value,
}: {
  children: ReactNode;
  value: SceneTabId;
}) => (
  <TabsPanel
    className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain pb-3 focus-visible:outline-none"
    value={value}
  >
    {children}
  </TabsPanel>
);
