// Runs apps-script/OrdersSheet.gs in a Node VM with an in-memory Google Sheets stub.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { normalizePhone } from "../src/phone.js";
import { PHONE_CASES } from "./fixtures.js";

function loadScript() {
  const rows: unknown[][] = [["Date", "Order ID", "Products", "Amount", "Channel", "Source", "Ad", "Customer", "Status", "Phone"]];
  const sheet = {
    getLastRow: () => rows.length,
    appendRow: (r: unknown[]) => void rows.push(r),
    getRange: (row: number, col: number, nRows = 1) => ({
      getValues: () => rows.slice(row - 1, row - 1 + nRows).map((r) => [r[col - 1]]),
      setValue: (v: unknown) => void (rows[row - 1][col - 1] = v),
    }),
  };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => sheet }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }),
    },
  });
  vm.runInContext(readFileSync(new URL("../apps-script/OrdersSheet.gs", import.meta.url), "utf8"), ctx);
  const post = (body: object) =>
    JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: "SET_ME", ...body }) } }).text);
  return { ctx, rows, post };
}

describe("OrdersSheet.gs", () => {
  it("normalises phones exactly like src/phone.ts", () => {
    const { ctx } = loadScript();
    for (const [input] of PHONE_CASES) expect(ctx.normalizePhone(input)).toBe(normalizePhone(input));
  });

  it("rejects a wrong secret", () => {
    const { ctx, rows } = loadScript();
    const res = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ secret: "nope", orderId: "N1" }) } }).text);
    expect(res.ok).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it("appends orders and recognises a returning customer across phone formats", () => {
    const { rows, post } = loadScript();
    post({ orderId: "N1", products: "1× Kit", amount: 5700, source: "Paid ad", ad: "ad: A", phone: "060 123 4567" });
    post({ orderId: "N2", products: "1× Kit", amount: 5700, source: "Unknown", phone: "+381 (0)60 123 4567" });
    expect(rows[1].slice(1, 9)).toEqual(["N1", "1× Kit", 5700, "Website", "Paid ad", "ad: A", "New", "New"]);
    expect(rows[2][5]).toBe("Returning customer");
    expect(rows[2][7]).toBe("Returning");
  });

  it("sets the status of the matching order", () => {
    const { rows, post } = loadScript();
    post({ orderId: "N1", amount: 1, phone: "0601234567" });
    post({ orderId: "N2", amount: 1, phone: "0611234567" });
    expect(post({ action: "status", orderId: "N1", status: "Delivered" })).toEqual({ ok: true, row: 2 });
    expect(rows[1][8]).toBe("Delivered");
    expect(rows[2][8]).toBe("New");
    expect(post({ action: "status", orderId: "N9", status: "Delivered" }).ok).toBe(false);
  });
});
