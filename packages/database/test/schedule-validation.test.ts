import { test } from "node:test";
import assert from "node:assert/strict";
import { validateScheduleExpression, validateScheduleIntent } from "../src/schedule-validation.js";
import type { AgentIntent } from "@4evergent/shared";

// A real 56-char StrKey ed25519 public key (checksum-valid).
const VALID_ISSUER = "GDI73WJ4SX7LOG3XZDJC3KCK6ED6E5NBYK2JUBQSPBCNNWEG3ZN7T75U";
const VALID_DESTINATION = "GB3KJPLFUYN5VL6R3GU3EGCGVCKFDSD7BEDX42HWG5BWFKB3KQGJJRMA";

test("schedule timezone: daily 09:00 returns distinct instants in all four zones", () => {
  const from = new Date("2026-10-12T12:00:00Z");
  const expected = {
    UTC: "2026-10-13T09:00:00.000Z",
    "America/New_York": "2026-10-12T13:00:00.000Z",
    "Europe/London": "2026-10-13T08:00:00.000Z",
    "Asia/Tokyo": "2026-10-13T00:00:00.000Z",
  };
  const instants = new Set<string>();
  for (const [zone, instant] of Object.entries(expected)) {
    const result = validateScheduleExpression("0 9 * * *", zone, from);
    assert.equal(result.valid, true);
    assert.equal(result.nextRunAt, instant, zone);
    const wallTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(new Date(result.nextRunAt!));
    assert.equal(wallTime, "09:00", zone);
    instants.add(result.nextRunAt!);
  }
  assert.equal(instants.size, 4);
});

test("schedule timezone: New York offset is four hours in EDT and five in EST", () => {
  for (const [date, offsetHours] of [["2026-07-15", 4], ["2026-12-15", 5]] as const) {
    const from = new Date(date + "T00:00:00Z");
    const utc = validateScheduleExpression("0 9 * * *", "UTC", from);
    const ny = validateScheduleExpression("0 9 * * *", "America/New_York", from);
    assert.equal(utc.valid, true);
    assert.equal(ny.valid, true);
    assert.equal((Date.parse(ny.nextRunAt!) - Date.parse(utc.nextRunAt!)) / 3_600_000, offsetHours);
  }
});

test("schedule timezone: DST gaps skip missing minutes and overlaps use the next matching instant", () => {
  const gap = validateScheduleExpression("30 2 * * *", "America/New_York", new Date("2026-03-08T06:59:00Z"));
  assert.equal(gap.nextRunAt, "2026-03-09T06:30:00.000Z");
  const first = validateScheduleExpression("30 1 * * *", "America/New_York", new Date("2026-11-01T05:00:00Z"));
  assert.equal(first.nextRunAt, "2026-11-01T05:30:00.000Z");
  const second = validateScheduleExpression("30 1 * * *", "America/New_York", new Date(first.nextRunAt!));
  assert.equal(second.nextRunAt, "2026-11-01T06:30:00.000Z");
});

function makeIntent(over: Partial<AgentIntent> = {}): AgentIntent {
  return {
    type: "payment",
    asset: "XLM",
    destination: VALID_DESTINATION,
    amount: "10",
    reason: "test schedule",
    ...over,
  } as AgentIntent;
}

test("validateScheduleIntent: XLM schedule without assetDetails is valid", () => {
  const r = validateScheduleIntent(makeIntent());
  assert.equal(r.valid, true);
});

test("validateScheduleIntent: non-XLM schedule without assetDetails is rejected naming the missing issuer", () => {
  const r = validateScheduleIntent(makeIntent({ asset: "USDC" }));
  assert.equal(r.valid, false);
  assert.match(r.error!, /issuer/i);
});

test("validateScheduleIntent: BTC schedule without assetDetails is rejected naming the missing issuer", () => {
  const r = validateScheduleIntent(makeIntent({ asset: "BTC" }));
  assert.equal(r.valid, false);
  assert.match(r.error!, /issuer/i);
});

test("validateScheduleIntent: non-XLM schedule with assetDetails but null issuer is rejected", () => {
  const r = validateScheduleIntent(
    makeIntent({ asset: "USDC", assetDetails: { code: "USDC", issuer: null } })
  );
  assert.equal(r.valid, false);
  assert.match(r.error!, /issuer/i);
});

test("validateScheduleIntent: non-XLM schedule with a valid issuer is accepted", () => {
  const r = validateScheduleIntent(
    makeIntent({ asset: "USDC", assetDetails: { code: "USDC", issuer: VALID_ISSUER } })
  );
  assert.equal(r.valid, true);
});

test("validateScheduleIntent: non-payment intent is rejected", () => {
  const r = validateScheduleIntent({
    type: "trustline",
    assetCode: "USDC",
    issuer: VALID_ISSUER,
    reason: "test",
  } as AgentIntent);
  assert.equal(r.valid, false);
  assert.match(r.error!, /unsupported intent type/);
});
