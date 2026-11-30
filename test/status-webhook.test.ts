import { describe, expect, it, vi } from "vitest";
import { handleStatusUpdate } from "../src/status-webhook.js";
import { parseStatusCallback, withStatusLine } from "../src/telegram.js";

const env = { TELEGRAM_WEBHOOK_SECRET: "sec", TELEGRAM_CHAT_ID: "-100" };
const click = (data: string, chatId = -100) => ({
  callback_query: {
    id: "q1",
    data,
    from: { first_name: "Mila" },
    message: { message_id: 7, chat: { id: chatId }, text: "New order N1\n\nStatus: 📦 Shipped · old" },
  },
});

describe("parseStatusCallback", () => {
  it("accepts only known statuses", () => {
    expect(parseStatusCallback("s:delivered:N1")).toEqual({ key: "delivered", orderId: "N1" });
    expect(parseStatusCallback("s:toString:N1")).toBeNull();
    expect(parseStatusCallback("x:delivered:N1")).toBeNull();
  });
});

describe("withStatusLine", () => {
  it("replaces the previous status instead of stacking lines", () => {
    expect(withStatusLine("Order\n\nStatus: old", "new")).toBe("Order\n\nStatus: new");
  });
});

describe("handleStatusUpdate", () => {
  const deps = () => ({
    env,
    updateSheet: vi.fn().mockResolvedValue("ok"),
    telegram: vi.fn().mockResolvedValue({ ok: true }),
    now: new Date("2026-11-30T10:15:00Z"),
  });

  it("rejects calls without the webhook secret", async () => {
    const d = deps();
    expect((await handleStatusUpdate("wrong", click("s:delivered:N1"), d)).status).toBe(401);
    expect(d.updateSheet).not.toHaveBeenCalled();
  });

  it("ignores clicks from other chats", async () => {
    const d = deps();
    await handleStatusUpdate("sec", click("s:delivered:N1", 123), d);
    expect(d.updateSheet).not.toHaveBeenCalled();
  });

  it("writes the status to the sheet and updates the message", async () => {
    const d = deps();
    const r = await handleStatusUpdate("sec", click("s:delivered:N1"), d);
    expect(r).toMatchObject({ status: 200, orderId: "N1", newStatus: "Delivered", sheet: "ok" });
    expect(d.updateSheet).toHaveBeenCalledWith("N1", "Delivered");
    const edit = d.telegram.mock.calls.find((c) => c[0] === "editMessageText")![1];
    expect(edit.text).toBe("New order N1\n\nStatus: ✅ Delivered · Mila, 2026-11-30 10:15 UTC");
  });

  it("tells the team when the sheet was not updated", async () => {
    const d = deps();
    d.updateSheet.mockResolvedValue("fail");
    await handleStatusUpdate("sec", click("s:cancelled:N1"), d);
    const answer = d.telegram.mock.calls.find((c) => c[0] === "answerCallbackQuery")![1];
    expect(answer.text).toContain("sheet not updated");
  });
});
