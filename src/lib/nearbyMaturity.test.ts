import { describe, expect, it } from "vite-plus/test";
import { buildNearbyMaturity } from "./nearbyMaturity";
import type { DepositWithBank } from "../types";

function deposit(overrides: Partial<DepositWithBank>): DepositWithBank {
  return {
    id: "1",
    user_id: "u",
    bank_id: "b",
    amount: 100_000,
    period_value: 3,
    period_unit: "months",
    interest_rate: 3,
    interest: 750,
    start_date: "2026-08-10",
    end_date: "2026-11-10",
    created_at: "2026-08-10",
    bank_name: "HSBC",
    ...overrides,
  };
}

const TARGET = "2026-11-10";

describe("buildNearbyMaturity", () => {
  it("shows the nearest two deposits before and after the target", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "b-far", end_date: "2026-11-03" }),
        deposit({ id: "b-near", end_date: "2026-11-09" }),
        deposit({ id: "b-mid", end_date: "2026-11-05" }),
        deposit({ id: "target", end_date: TARGET }),
        deposit({ id: "a-near", end_date: "2026-11-12" }),
        deposit({ id: "a-far", end_date: "2026-11-20" }),
        deposit({ id: "a-mid", end_date: "2026-11-15" }),
      ],
      TARGET,
    );

    expect(result.days.map((d) => d.date)).toEqual([
      "2026-11-05",
      "2026-11-09",
      "2026-11-10",
      "2026-11-12",
      "2026-11-15",
    ]);
    expect(result.count).toBe(5);
  });

  it("keeps deposits far outside any fixed day window", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "before", end_date: "2026-11-02" }),
        deposit({ id: "after", end_date: "2026-11-18" }),
      ],
      TARGET,
    );

    expect(result.hasAny).toBe(true);
    expect(result.days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-18"]);
  });

  it("shows whatever exists when a side has fewer than two deposits", () => {
    const result = buildNearbyMaturity(
      [deposit({ id: "only-before", end_date: "2026-11-09" })],
      TARGET,
    );

    expect(result.days.map((d) => d.date)).toEqual(["2026-11-09"]);
    expect(result.count).toBe(1);
  });

  it("excludes the deposit being edited, from both the list and the totals", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "self", amount: 900_000, end_date: TARGET }),
        deposit({ id: "other", amount: 100_000, end_date: TARGET }),
      ],
      TARGET,
      { excludeId: "self" },
    );

    expect(result.days[0].deposits.map((d) => d.id)).toEqual(["other"]);
    expect(result.count).toBe(1);
    expect(result.totalAmount).toBe(100_000);
    expect(result.sameDayCount).toBe(1);
    expect(result.sameDayAmount).toBe(100_000);
  });

  it("groups same-day deposits and sorts the larger amount first", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "small", amount: 50_000, end_date: TARGET }),
        deposit({ id: "large", amount: 500_000, end_date: TARGET }),
      ],
      TARGET,
    );

    expect(result.days).toHaveLength(1);
    expect(result.days[0].count).toBe(2);
    expect(result.days[0].amount).toBe(550_000);
    expect(result.days[0].interest).toBe(1_500);
    expect(result.days[0].deposits.map((d) => d.id)).toEqual(["large", "small"]);
    expect(result.days[0].daysFromTarget).toBe(0);
    expect(result.days[0].isTargetDay).toBe(true);
  });

  it("reports the target day separately from the whole set", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "same", amount: 200_000, end_date: TARGET }),
        deposit({ id: "near", amount: 300_000, end_date: "2026-11-13" }),
      ],
      TARGET,
    );

    expect(result.count).toBe(2);
    expect(result.totalAmount).toBe(500_000);
    expect(result.sameDayCount).toBe(1);
    expect(result.sameDayAmount).toBe(200_000);
  });

  it("counts days before and after the target with the right sign", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "before", end_date: "2026-11-07" }),
        deposit({ id: "after", end_date: "2026-11-14" }),
      ],
      TARGET,
    );

    expect(result.days.map((d) => d.daysFromTarget)).toEqual([-3, 4]);
  });

  it("crosses a year boundary without losing the neighbours", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "before", end_date: "2026-12-28" }),
        deposit({ id: "target", end_date: "2027-01-02" }),
        deposit({ id: "after-near", end_date: "2027-01-09" }),
        deposit({ id: "after-far", end_date: "2027-01-10" }),
      ],
      "2027-01-02",
    );

    expect(result.windowStart).toBe("2026-12-28");
    expect(result.windowEnd).toBe("2027-01-10");
    expect(result.days.map((d) => d.date)).toEqual([
      "2026-12-28",
      "2027-01-02",
      "2027-01-09",
      "2027-01-10",
    ]);
  });

  it("accepts caller-supplied counts per side", () => {
    const result = buildNearbyMaturity(
      [
        deposit({ id: "b1", end_date: "2026-11-08" }),
        deposit({ id: "b2", end_date: "2026-11-09" }),
        deposit({ id: "a1", end_date: "2026-11-12" }),
        deposit({ id: "a2", end_date: "2026-11-13" }),
      ],
      TARGET,
      { beforeCount: 1, afterCount: 1 },
    );

    expect(result.days.map((d) => d.date)).toEqual(["2026-11-09", "2026-11-12"]);
    expect(result.count).toBe(2);
  });

  it("returns an empty result for an invalid target date", () => {
    const result = buildNearbyMaturity([deposit({ end_date: TARGET })], "not-a-date");

    expect(result.hasAny).toBe(false);
    expect(result.count).toBe(0);
  });

  it("does not mutate the deposit list it was given", () => {
    const deposits = [
      deposit({ id: "a", end_date: "2026-11-14" }),
      deposit({ id: "b", end_date: "2026-11-09" }),
    ];
    const before = deposits.map((d) => d.id);

    buildNearbyMaturity(deposits, TARGET);

    expect(deposits.map((d) => d.id)).toEqual(before);
  });
});
