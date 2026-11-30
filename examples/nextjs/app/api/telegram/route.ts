// Telegram bot webhook. Register once:
// curl "https://api.telegram.org/bot$TOKEN/setWebhook?url=https://your-site/api/telegram&secret_token=$TELEGRAM_WEBHOOK_SECRET&allowed_updates=[\"callback_query\"]"
import { NextResponse } from "next/server";
import { handleStatusUpdate } from "meta-capi-tracking";

export async function POST(req: Request) {
  const update = await req.json().catch(() => null);
  const r = await handleStatusUpdate(req.headers.get("x-telegram-bot-api-secret-token"), update, { env: process.env });
  return NextResponse.json({ ok: r.status === 200 }, { status: r.status });
}
