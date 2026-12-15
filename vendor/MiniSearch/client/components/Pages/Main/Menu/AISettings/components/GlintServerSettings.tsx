import { Alert, Button, Group, PasswordInput, Stack, Text } from "@mantine/core";
import { useEffect, useState } from "react";

type Status = {
  connected: boolean;
  keyId: string;
  usage: { dailyLimit: number; used: number; remaining: number; resetAt: string };
  server: { state: string; model: string | null; modelCandidate: string;
    progress: number; error: string | null; cpu: { logicalCores: number };
    gpu: string; memory: { freeBytes: number }; modelCached: boolean };
};

export function GlintServerSettings() {
  const [key, setKey] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const response = await fetch("/glint-ai/session", { credentials: "same-origin", cache: "no-store" });
        if (alive) setStatus(response.ok ? (await response.json()) as Status : null);
      } catch { if (alive) setStatus(null); }
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 5000);
    return () => { alive = false; window.clearInterval(interval); };
  }, []);

  const connect = async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/glint-ai/connect", { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
      const body = await response.json();
      if (!response.ok) { setError(body.error || "Unable to connect to Glint Server."); return; }
      setStatus(body as Status);
      setKey("");
    } catch { setError("Unable to connect to Glint Server."); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/glint-ai/disconnect", { method: "POST", credentials: "same-origin" });
      if (!response.ok) throw new Error();
      setStatus(null);
    } catch { setError("Unable to disconnect from Glint Server."); }
    finally { setBusy(false); }
  };

  return <Stack gap="sm">
    <Text size="sm">Glint Server runs AI inference on the machine hosting Glint. Your AI prompts and search result context are sent to that server. Your browsing history is not sent.</Text>
    <Text size="sm" fw={600}>Authentication</Text>
    {status ? <>
      <Text size="sm" c="green">Connected to Glint Server</Text>
      <Text size="xs" c="dimmed">Key ID: {status.keyId}</Text>
      <Button variant="light" onClick={() => void disconnect()} loading={busy}>Disconnect</Button>
      <Text size="sm" fw={600}>Server information</Text>
      <Text size="sm">Status: {status.server.state}</Text>
      <Text size="sm">Loaded model: {status.server.model || "None"}</Text>
      <Text size="sm">CPU: {status.server.cpu.logicalCores} logical cores</Text>
      <Text size="sm">GPU: {status.server.gpu}</Text>
      <Text size="sm">Available memory: {(status.server.memory.freeBytes / 1073741824).toFixed(1)} GiB</Text>
      {status.server.state === "downloading" && <Text size="sm">Model download: {status.server.progress}%</Text>}
      {status.server.error && <Alert color="red">{status.server.error}</Alert>}
      <Text size="sm" fw={600}>Daily AI Usage</Text>
      <Group gap="lg"><Text size="sm">Daily limit: {status.usage.dailyLimit}</Text>
      <Text size="sm">Requests used: {status.usage.used}</Text>
      <Text size="sm">Requests remaining: {status.usage.remaining}</Text></Group>
      <Text size="xs" c="dimmed">Resets at {new Date(status.usage.resetAt).toUTCString()}</Text>
      {status.usage.remaining === 0 && <Alert color="yellow" title="Daily AI limit reached">Your quota will reset at midnight UTC.</Alert>}
    </> : <>
      <Text size="sm" c="dimmed">Disconnected</Text>
      <PasswordInput label="API key" value={key} onChange={event => setKey(event.currentTarget.value)}
        autoComplete="off" placeholder="glint_ai_..." />
      <Button onClick={() => void connect()} loading={busy} disabled={!key.trim()}>Connect</Button>
    </>}
    {error && <Alert color="red">{error}</Alert>}
  </Stack>;
}
