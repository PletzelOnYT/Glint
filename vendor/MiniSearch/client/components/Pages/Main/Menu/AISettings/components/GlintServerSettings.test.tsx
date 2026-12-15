import { MantineProvider } from "@mantine/core";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GlintServerSettings } from "./GlintServerSettings";

const connected = {
  connected: true,
  keyId: "key_test",
  usage: { dailyLimit: 100, used: 7, remaining: 93, resetAt: "2026-12-16T00:00:00Z" },
  server: { state: "ready", model: "Qwen test", modelCandidate: "Qwen test", progress: 100,
    error: null, cpu: { logicalCores: 4 }, gpu: "CPU", memory: { freeBytes: 4_000_000_000 }, modelCached: true },
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Glint Server settings integration", () => {
  it("retains key entry, show/hide, Connect, errors, status, quotas and Disconnect", async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/glint-ai/session") return { ok: false, status: 401 };
      if (url === "/glint-ai/connect") {
        const key = JSON.parse(options?.body as string).key;
        return key === "glint_ai_valid"
          ? { ok: true, json: async () => connected }
          : { ok: false, json: async () => ({ error: "Invalid API key." }) };
      }
      if (url === "/glint-ai/disconnect") return { ok: true };
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<MantineProvider><GlintServerSettings /></MantineProvider>);

    const key = screen.getByLabelText("API key");
    expect(key).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Toggle password visibility" })).toBeInTheDocument();
    fireEvent.change(key, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Invalid API key.")).toBeInTheDocument();
    fireEvent.change(key, { target: { value: "glint_ai_valid" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByText("Connected to Glint Server")).toBeInTheDocument();
    expect(screen.getByText("Loaded model: Qwen test")).toBeInTheDocument();
    expect(screen.getByText("Requests remaining: 93")).toBeInTheDocument();
    expect(screen.getByText("Requests used: 7")).toBeInTheDocument();
    expect(screen.getByText(/Resets at/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(screen.getByText("Disconnected")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith("/glint-ai/disconnect", expect.objectContaining({ method: "POST" }));
  });
});
