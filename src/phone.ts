// Phone normalisation shared by the CAPI hash and the order table (apps-script/OrdersSheet.gs
// contains the same algorithm; test/apps-script.test.ts checks that both give identical output).
//
// Output: E.164 digits without "+", e.g. "381601234567".
//   060 123 4567          -> 381601234567
//   +381 60 123 4567      -> 381601234567
//   00381 60 123 4567     -> 381601234567
//   +381 (0)60 123 4567   -> 381601234567   (trunk "0" after the country code is dropped)
// Numbers with another country code are returned as digits only.
export function normalizePhone(phone: string, countryCode = "381") {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith(`${countryCode}0`)) return countryCode + d.slice(countryCode.length + 1);
  if (d.startsWith(countryCode)) return d;
  if (d.startsWith("0")) return countryCode + d.slice(1);
  return d;
}
