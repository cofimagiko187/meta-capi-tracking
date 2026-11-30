import { describe, expect, it, vi } from "vitest";
import { buildOrderRow, deliveryOutcome, notifyTelegram, orderMessage, sendToSheet } from "../src/orders.js";

const now = 10_000_000_000;
const row = buildOrderRow({
  orderId: "N1",
  lines: [{ name: "Bladder kit", qty: 2 }],
  total: 11400,
  phone: "0601234567",
  touch: { utmMedium: "paid_social", utmCampaign: "Sales", utmContent: "friend-water-v1", landing: "/story/sleep", at: now },
  now,
});

describe("buildOrderRow", () => {
  it("joins the order with the ad that brought the customer", () => {
    expect(row).toMatchObject({
      products: "2× Bladder kit",
      source: "Paid ad",
      ad: "campaign: Sales · ad: friend-water-v1 · landing: /story/sleep",
      status: "New",
    });
  });
});

describe("orderMessage", () => {
  it("escapes HTML from customer input", () => {
    expect(orderMessage(row, { name: "<b>Ana</b>" })).toContain("&lt;b&gt;Ana&lt;/b&gt;");
  });
});

describe("deliveryOutcome", () => {
  it.each([
    [["off", "off"], "local-only"],
    [["ok", "fail"], "accepted"],
    [["fail", "off"], "failed"],
    [["fail", "fail"], "failed"],
  ] as const)("%j -> %s", (results, expected) => expect(deliveryOutcome([...results])).toBe(expected));
});

describe("sinks", () => {
  it("are off when not configured and never call the network", async () => {
    const f = vi.fn();
    expect(await sendToSheet({}, {}, f as unknown as typeof fetch)).toBe("off");
    expect(await notifyTelegram("x", "N1", {}, f as unknown as typeof fetch)).toBe("off");
    expect(f).not.toHaveBeenCalled();
  });

  it("send the shared secret to the sheet and require ok:true back", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: false }) });
    const r = await sendToSheet({ orderId: "N1" }, { SHEETS_WEBHOOK_URL: "https://x", SHEETS_SECRET: "s" }, f as unknown as typeof fetch);
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ secret: "s", orderId: "N1" });
    expect(r).toBe("fail");
  });

  it("attaches status buttons to the Telegram alert", async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const r = await notifyTelegram("hi", "N1", { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "-1" }, f as unknown as typeof fetch);
    const sent = JSON.parse(f.mock.calls[0][1].body);
    expect(r).toBe("ok");
    expect(sent.reply_markup.inline_keyboard[0].map((b: { callback_data: string }) => b.callback_data)).toEqual([
      "s:shipped:N1",
      "s:delivered:N1",
      "s:cancelled:N1",
    ]);
  });
});
