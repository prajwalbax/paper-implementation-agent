import "server-only";
import { getServerConfig } from "./config";

export type AlertEvent = "spend_80" | "spend_100" | "extract_config_error";

/**
 * Operational alerts. Always logged; also POSTed to ALERT_WEBHOOK_URL when set. The body carries
 * both `text` (Slack) and `content` (Discord), so either kind of incoming webhook accepts it.
 * Never include receipt contents.
 */
export async function sendAlert(event: AlertEvent, message: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const line = `[alert] ${event}: ${message}`;
  console.error(line);
  const url = getServerConfig().ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `Snap-to-Sheet ${line}`, content: `Snap-to-Sheet ${line}`, event }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error(`[alert] webhook returned ${res.status}`);
  } catch (e) {
    console.error(`[alert] webhook failed: ${e instanceof Error ? e.message : e}`);
  }
}

// Config errors can fire on every request; alert at most once per process per hour.
let lastConfigAlert = 0;
export function alertConfigErrorThrottled(message: string, now = Date.now()) {
  if (now - lastConfigAlert < 3_600_000) return;
  lastConfigAlert = now;
  void sendAlert("extract_config_error", message);
}

/** Which threshold (0, 80, 100) monthly spend has reached. */
export function spendLevel(costMicros: number, capUsd: number): 0 | 80 | 100 {
  const cap = capUsd * 1_000_000;
  if (costMicros >= cap) return 100;
  if (costMicros >= cap * 0.8) return 80;
  return 0;
}
