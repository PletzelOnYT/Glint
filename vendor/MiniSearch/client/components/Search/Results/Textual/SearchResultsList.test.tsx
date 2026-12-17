import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";

import type { TextSearchResult } from "@/modules/types";

import { setReducedMotionPreference } from "../testUtils";
import SearchResultsList from "./SearchResultsList";

afterEach(() => {
  setReducedMotionPreference(false);
  vi.unstubAllGlobals();
  delete (window as Window & { glintFavicons?: unknown }).glintFavicons;
});

describe("SearchResultsList", () => {
  const mockResults: TextSearchResult[] = [
    ["First Title", "First snippet text", "https://example.com/first"],
    ["Second Title", "Second snippet text", "https://example.com/second"],
  ];
  // Mirrors the default `searchResultsLimit`, so a reintroduced per-index
  // stagger pushes the last result far past the timeouts asserted below.
  const manyResults: TextSearchResult[] = Array.from(
    { length: 15 },
    (_, index) => [
      `Result ${index + 1}`,
      `Snippet ${index + 1}`,
      `https://example.com/result-${index + 1}`,
    ],
  );
  const lastResultTitle = "Result 15";

  it("renders a list of results after transition", async () => {
    render(
      <MantineProvider>
        <SearchResultsList searchResults={mockResults} />
      </MantineProvider>,
    );

    await waitFor(
      () => {
        mockResults.forEach(([title]) => {
          expect(screen.getByText(title)).toBeInTheDocument();
        });
      },
      { timeout: 2000 },
    );
  });

  it("renders snippets for each result", async () => {
    render(
      <MantineProvider>
        <SearchResultsList searchResults={mockResults} />
      </MantineProvider>,
    );

    await waitFor(
      () => {
        mockResults.forEach(([, snippet]) => {
          expect(screen.getByText(snippet)).toBeInTheDocument();
        });
      },
      { timeout: 2000 },
    );
  });

  it("does not leave later results waiting behind a long stagger", async () => {
    render(
      <MantineProvider>
        <SearchResultsList searchResults={manyResults} />
      </MantineProvider>,
    );

    await waitFor(
      () => expect(screen.getByText(lastResultTitle)).toBeInTheDocument(),
      {
        timeout: 1000,
      },
    );
  });

  it("skips the animation when reduced motion is preferred", async () => {
    setReducedMotionPreference(true);

    render(
      <MantineProvider>
        <SearchResultsList searchResults={manyResults} />
      </MantineProvider>,
    );

    const resultTitle = await waitFor(() => screen.getByText(lastResultTitle), {
      timeout: 1000,
    });
    const resultStack = resultTitle.closest(".mantine-Stack-root");

    expect(resultStack).toBeInTheDocument();
    expect(resultStack?.getAttribute("style") ?? "").not.toContain(
      "transition",
    );
  });

  it("renders links with correct href", async () => {
    render(
      <MantineProvider>
        <SearchResultsList searchResults={mockResults} />
      </MantineProvider>,
    );

    await waitFor(
      () => {
        mockResults.forEach(([title, , url]) => {
          const link = screen.getByRole("link", { name: title });
          expect(link).toHaveAttribute("href", url);
        });
      },
      { timeout: 2000 },
    );
  });

  it("uses only a visited site's cached icon and keeps a fallback for other results", async () => {
    const icon = "data:image/png;base64,iVBORw0KGgo=";
    (window as Window & { glintFavicons?: unknown }).glintFavicons = {
      originOf: (url: string) => new URL(url).origin,
      get: async (url: string) => url.includes("example.com") ? icon : null,
    };
    render(
      <MantineProvider>
        <SearchResultsList searchResults={[
          ["Cached", "Cached snippet", "https://example.com/page"],
          ["Unseen", "Unseen snippet", "https://unseen.org/page"],
        ]} />
      </MantineProvider>,
    );
    await waitFor(() => {
      const favicons = screen.getAllByTestId("result-favicon");
      expect(favicons[0].querySelector("img")).toHaveAttribute("src", icon);
      expect(favicons[1]).toHaveTextContent("U");
    });
  });

  it("actively resolves an unseen result icon without navigating to its site", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const icon = "data:image/png;base64,iVBORw0KGgo=";
    const loaded: string[] = [];
    (window as Window & { glintFavicons?: unknown }).glintFavicons = {
      originOf: (url: string) => new URL(url).origin,
      get: async () => null,
      ensure: async (url: string) => { loaded.push(url); return icon; },
    };
    render(
      <MantineProvider>
        <SearchResultsList searchResults={[["Unseen", "Snippet", "https://unseen.org/page"]]} />
      </MantineProvider>,
    );
    await waitFor(() => {
      expect(loaded).toEqual(["https://unseen.org/page"]);
      expect(screen.getByTestId("result-favicon").querySelector("img"))
        .toHaveAttribute("src", icon);
    });
  });

  it("renders empty list when no results", () => {
    render(
      <MantineProvider>
        <SearchResultsList searchResults={[]} />
      </MantineProvider>,
    );

    const stack = document.querySelector(".mantine-Stack-root");
    expect(stack).toBeInTheDocument();
    expect(stack?.children.length).toBe(0);
  });
});
