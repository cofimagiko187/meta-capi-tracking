// Telegram webhook handler: a click on "Shipped / Delivered / Cancelled" updates the order
// row in the sheet and appends a status line to the original message.
import { sendToSheet, type Result } from "./orders.js";
import { parseStatusCallback, STATUSES, statusKeyboard, tg, withStatusLine } from "./telegram.js";

export type Deps = {
  env: Record<string, string | undefined>;
  updateSheet?: (orderId: string, status: string) => Promise<Result>;
  telegram?: (method: string, body: Record<string, unknown>) => Promise<unknown>;
  now?: Date;
};

export async function handleStatusUpdate(secretHeader: string | null, update: any, deps: Deps) {
  const { env } = deps;
  // 1. Only Telegram knows the secret set with setWebhook(secret_token).
  if (!env.TELEGRAM_WEBHOOK_SECRET || secretHeader !== env.TELEGRAM_WEBHOOK_SECRET) return { status: 401 as const };

  const q = update?.callback_query;
  if (!q?.message) return { status: 200 as const, ignored: "not a button click" };
  // 2. Only our own order group.
  if (String(q.message.chat?.id) !== String(env.TELEGRAM_CHAT_ID)) return { status: 200 as const, ignored: "other chat" };
  const parsed = parseStatusCallback(q.data);
  if (!parsed) return { status: 200 as const, ignored: "unknown button" };

  const status = STATUSES[parsed.key];
  const updateSheet =
    deps.updateSheet ?? ((orderId, s) => sendToSheet({ action: "status", orderId, status: s }, env));
  const telegram = deps.telegram ?? ((m, b) => tg(m, b, env));

  const sheet = await updateSheet(parsed.orderId, status.sheet);
  const who = [q.from?.first_name, q.from?.last_name].filter(Boolean).join(" ") || "someone";
  const when = (deps.now ?? new Date()).toISOString().slice(0, 16).replace("T", " ");
  const warning = sheet === "ok" ? "" : " (sheet not updated)";

  await telegram("editMessageText", {
    chat_id: q.message.chat.id,
    message_id: q.message.message_id,
    text: withStatusLine(String(q.message.text ?? ""), `${status.label} · ${who}, ${when} UTC${warning}`),
    entities: q.message.entities,
    reply_markup: statusKeyboard(parsed.orderId),
  });
  await telegram("answerCallbackQuery", { callback_query_id: q.id, text: `${status.label}${warning}` });
  return { status: 200 as const, orderId: parsed.orderId, newStatus: status.sheet, sheet };
}
