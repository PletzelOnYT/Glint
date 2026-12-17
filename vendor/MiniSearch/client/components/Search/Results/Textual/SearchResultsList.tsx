import {
  em,
  Flex,
  Stack,
  Text,
  Tooltip,
  Transition,
  UnstyledButton,
} from "@mantine/core";
import { useMediaQuery, useReducedMotion } from "@mantine/hooks";
import { useEffect, useState } from "react";

import { addLogEntry } from "@/modules/logEntries";
import { getHostname } from "@/modules/stringFormatters";
import type { TextSearchResult } from "@/modules/types";

import ResultFavicon from "../ResultFavicon";

export default function SearchResultsList({
  searchResults,
}: {
  searchResults: TextSearchResult[];
}) {
  const compact = useMediaQuery(`(max-width: ${em(720)})`);
  const shouldReduceMotion = useReducedMotion();
  const [canStartTransition, setCanStartTransition] = useState(false);

  useEffect(() => {
    setCanStartTransition(true);
  }, []);

  return (
    <Stack gap={40}>
      {searchResults.map(([title, snippet, url], index) => (
        <Transition
          key={url}
          mounted={canStartTransition}
          transition="fade"
          timingFunction="ease"
          enterDelay={shouldReduceMotion ? 0 : Math.min(index, 5) * 40}
          duration={shouldReduceMotion ? 0 : 250}
        >
          {(styles) => (
            <Stack gap={16} style={styles}>
              <Flex
                align={compact ? "flex-start" : "center"}
                direction={compact ? "column" : "row"}
                justify="space-between"
                gap={compact ? 6 : 16}
                style={{ minWidth: 0, width: "100%" }}
              >
                <UnstyledButton
                  variant="transparent"
                  component="a"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="search-result-link"
                  style={{ minWidth: 0, flex: compact ? "none" : "1 1 auto", maxWidth: "100%" }}
                  onClick={() => addLogEntry("User clicked a text result")}
                >
                  <Text fw="bold" c="var(--mantine-color-blue-3)" truncate>{title}</Text>
                </UnstyledButton>
                <Tooltip label={url}>
                  <UnstyledButton
                    variant="transparent"
                    component="a"
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ display: "inline-flex", alignItems: "center", gap: 8,
                      minWidth: 0, maxWidth: compact ? "100%" : "40%", flexShrink: 0 }}
                    onClick={() => addLogEntry("User clicked a text result")}
                  >
                    <ResultFavicon url={url} />
                    <Text size="sm" fs="italic" truncate>{getHostname(url)}</Text>
                  </UnstyledButton>
                </Tooltip>
              </Flex>
              <Text size="sm" c="dimmed" style={{ wordWrap: "break-word" }}>
                {snippet}
              </Text>
            </Stack>
          )}
        </Transition>
      ))}
    </Stack>
  );
}
