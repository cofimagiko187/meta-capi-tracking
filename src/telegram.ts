// Telegram: new-order alert with status buttons. A click on a button comes back
// through the bot webhook and updates the order row in the sheet.

export const STATUSES = {
  shipped: { label: "📦 Shipped", sheet: "Shipped" },
  delivered: { label: "✅ Delivered", sheet: "Delivered" },
  cancelled: { label: "❌ Cancelled", sheet: "Cancelled" },
} as const;
export type StatusKey = keyof typeof STATUSES;

/** Inline keyboard under the order message. callback_data = "s:<status>:<orderId>" (Telegram limit: 64 bytes). */
export function statusKeyboard(orderId: string) {
  return {
    inline_keyboard: [
      (Object.keys(STATUSES) as StatusKey[]).map((k) => ({ text: STATUSES[k].label, callback_data: `s:${k}:${orderId}` })),
    ],
  };
}

export function parseStatusCallback(data: unknown): { key: StatusKey; orderId: string } | null {
  const [tag, key, orderId] = String(data ?? "").split(":");
  if (tag !== "s" || !orderId || !Object.prototype.hasOwnProperty.call(STATUSES, key)) return null;
  return { key: key as StatusKey, orderId };
}

/** Replace any previous status line at the bottom of the message with the new one. */
export function withStatusLine(text: string, line: string) {
  return `${text.replace(/\n\nStatus: [\s\S]*$/, "")}\n\nStatus: ${line}`;
}

export const escapeHtml = (v: string) =>
  v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export async function tg(
  method: string,
  body: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  return res.json().catch(() => null);
}
