/**
 * Order table as a lightweight first-party customer store (Google Sheets + Apps Script).
 * Deploy: Extensions → Apps Script → paste → Deploy → Web app (execute as you, access: anyone).
 * The web app URL goes to SHEETS_WEBHOOK_URL, and SECRET must equal SHEETS_SECRET.
 *
 * Columns: A Date · B Order ID · C Products · D Amount · E Channel · F Source · G Ad
 *          H Customer (New / Returning) · I Status · J Phone
 */
const SECRET = "SET_ME"; // never commit the real value
const SHEET = "Orders";
const COL = { orderId: 2, source: 6, status: 9, phone: 10 };

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.secret !== SECRET) return json({ ok: false, error: "bad secret" });
  if (data.action === "status") return setStatus(data);

  const lock = LockService.getScriptLock(); // two orders at the same second must not take the same row
  lock.waitLock(20000);
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET);
    const last = sheet.getLastRow();
    const phone = normalizePhone(data.phone);

    // Identity resolution: the same phone number = the same customer.
    let returning = false;
    if (last > 1 && phone) {
      returning = sheet.getRange(2, COL.phone, last - 1, 1).getValues().some((r) => normalizePhone(r[0]) === phone);
    }
    let source = data.source || "Unknown";
    if (returning && source === "Unknown") source = "Returning customer";

    sheet.appendRow([
      new Date(), data.orderId, data.products, Number(data.amount), data.channel || "Website",
      source, data.ad || "", returning ? "Returning" : "New", data.status || "New", "'" + (data.phone || ""),
    ]);
    return json({ ok: true, row: sheet.getLastRow() });
  } finally {
    lock.releaseLock();
  }
}

// Called from the Telegram webhook: find the order by ID (newest first) and set its status.
function setStatus(data) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET);
  const n = sheet.getLastRow();
  if (n < 2) return json({ ok: false, error: "no rows" });
  const ids = sheet.getRange(2, COL.orderId, n - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === String(data.orderId)) {
      sheet.getRange(i + 2, COL.status).setValue(data.status);
      return json({ ok: true, row: i + 2 });
    }
  }
  return json({ ok: false, error: "order not found" });
}

// Same algorithm as src/phone.ts (checked by test/apps-script.test.ts): E.164 digits, e.g. 381601234567.
function normalizePhone(phone) {
  const cc = "381";
  let d = String(phone == null ? "" : phone).replace(/[^0-9]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith(cc + "0")) return cc + d.slice(cc.length + 1);
  if (d.startsWith(cc)) return d;
  if (d.startsWith("0")) return cc + d.slice(1);
  return d;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
