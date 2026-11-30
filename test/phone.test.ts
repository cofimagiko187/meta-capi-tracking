import { describe, expect, it } from "vitest";
import { normalizePhone } from "../src/phone.js";
import { PHONE_CASES } from "./fixtures.js";

describe("normalizePhone", () => {
  it.each(PHONE_CASES)("%j -> %j", (input, out) => expect(normalizePhone(input)).toBe(out));
});
