import { createRoot } from "react-dom/client";

import App from "./components/App/App";
import { historyDatabase } from "./modules/history";
import { addLogEntry } from "./modules/logEntries";
import { getQuery, getSettings, listenToSettingsChanges, textSearchResultsPubSub } from "./modules/pubSub";

// Modified for Glint integration (2026-12-15): offer retrieved public result
// titles to the same-origin parent. Glint uses them only after local opt-in.
const [, onTextResults] = textSearchResultsPubSub;
onTextResults((results) => {
  if (self.parent === self || !results.length) return;
  self.parent.postMessage({
    type: "glint:minisearch-results",
    query: getQuery(),
    results: results.slice(0, 10).map(([title, , url]) => ({ title, url })),
  }, self.location.origin);
});

const settings = getSettings();

historyDatabase.on("ready", () => {
  addLogEntry("History database initialized");
});

historyDatabase.on("close", () => {
  addLogEntry("History database connection closed");
});

if (settings.enableHistory) {
  try {
    await historyDatabase.open().catch((error: Error) => {
      addLogEntry(`Failed to open history database: ${error.message}`);
    });
  } catch (error) {
    addLogEntry(
      `History database initialization error: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

listenToSettingsChanges((newSettings) => {
  if (newSettings.enableHistory && !historyDatabase.isOpen()) {
    historyDatabase.open().catch((error: Error) => {
      addLogEntry(`Failed to open history database: ${error.message}`);
    });
  } else if (!newSettings.enableHistory && historyDatabase.isOpen()) {
    historyDatabase.close();
  }
});

createRoot(document.body.appendChild(document.createElement("div"))).render(
  <App />,
);

addLogEntry("App initialized");
