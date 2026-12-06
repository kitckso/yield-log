import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import type { DepositWithBank } from "../types";

dayjs.extend(customParseFormat);

/**
 * How many Deposits either side of a Maturity date the 附近到期 view reaches.
 * The nearest two before and the nearest two after are always shown, so the
 * form keeps a steady "2 before · target · 2 after" shape no matter how far
 * the closest neighbours actually are.
 */
export const NEARBY_BEFORE_COUNT = 2;
export const NEARBY_AFTER_COUNT = 2;

/** One calendar day holding the Deposits that mature on it. */
export interface NearbyMaturityDay {
  /** YYYY-MM-DD, the day itself. */
  date: string;
  /** Days from the target date. Negative before it, positive after. */
  daysFromTarget: number;
  isTargetDay: boolean;
  /** Largest first, so the biggest overlap is read first. */
  deposits: DepositWithBank[];
  amount: number;
  interest: number;
  count: number;
}

export interface NearbyMaturity {
  targetDate: string;
  windowStart: string;
  windowEnd: string;
  /** Only days that hold at least one Deposit, in calendar order. */
  days: NearbyMaturityDay[];
  count: number;
  totalAmount: number;
  totalInterest: number;
  sameDayCount: number;
  sameDayAmount: number;
  hasAny: boolean;
}

export interface NearbyMaturityOptions {
  /** The Deposit being edited, which must not count as its own neighbour. */
  excludeId?: string;
  /** How many nearest Deposits to keep before the target date. */
  beforeCount?: number;
  /** How many nearest Deposits to keep after the target date. */
  afterCount?: number;
}

/**
 * A stored YYYY-MM-DD is a calendar day, not an instant. Parsing it strictly
 * keeps it from being read as UTC midnight and landing on the previous day west
 * of Greenwich. A timestamp is read leniently so it still lands on the right day.
 */
function calendarDay(value: string): dayjs.Dayjs {
  return value.length === 10 ? dayjs(value, "YYYY-MM-DD", true) : dayjs(value).startOf("day");
}

function emptyResult(targetDate: string): NearbyMaturity {
  return {
    targetDate,
    windowStart: targetDate,
    windowEnd: targetDate,
    days: [],
    count: 0,
    totalAmount: 0,
    totalInterest: 0,
    sameDayCount: 0,
    sameDayAmount: 0,
    hasAny: false,
  };
}

/**
 * The nearest Deposits maturing either side of `targetDate`, grouped by day.
 * The target date's own Deposits are always included; the Deposit identified by
 * `excludeId` never is. Callers hand over the raw list and get back everything
 * the 附近到期 summary and popup need.
 */
export function buildNearbyMaturity(
  deposits: DepositWithBank[],
  targetDate: string,
  options: NearbyMaturityOptions = {},
): NearbyMaturity {
  const target = calendarDay(targetDate);
  if (!target.isValid()) return emptyResult(targetDate);

  const beforeCount = options.beforeCount ?? NEARBY_BEFORE_COUNT;
  const afterCount = options.afterCount ?? NEARBY_AFTER_COUNT;

  const before: DepositWithBank[] = [];
  const sameDay: DepositWithBank[] = [];
  const after: DepositWithBank[] = [];

  deposits.forEach((deposit) => {
    if (options.excludeId && deposit.id === options.excludeId) return;
    const end = calendarDay(deposit.end_date);
    if (!end.isValid()) return;
    if (end.isBefore(target, "day")) before.push(deposit);
    else if (end.isAfter(target, "day")) after.push(deposit);
    else sameDay.push(deposit);
  });

  // Nearest first: the closest maturities are the ones worth surfacing.
  before.sort(
    (a, b) => calendarDay(b.end_date).diff(calendarDay(a.end_date)) || a.id.localeCompare(b.id),
  );
  after.sort(
    (a, b) => calendarDay(a.end_date).diff(calendarDay(b.end_date)) || a.id.localeCompare(b.id),
  );

  const selected = [...before.slice(0, beforeCount), ...sameDay, ...after.slice(0, afterCount)];

  const byDate = new Map<string, DepositWithBank[]>();
  selected.forEach((deposit) => {
    const key = calendarDay(deposit.end_date).format("YYYY-MM-DD");
    const existing = byDate.get(key);
    if (existing) existing.push(deposit);
    else byDate.set(key, [deposit]);
  });

  const days: NearbyMaturityDay[] = Array.from(byDate, ([date, rows]) => {
    const sorted = [...rows].sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
    return {
      date,
      daysFromTarget: calendarDay(date).diff(target, "day"),
      isTargetDay: calendarDay(date).isSame(target, "day"),
      deposits: sorted,
      amount: sorted.reduce((sum, deposit) => sum + deposit.amount, 0),
      interest: sorted.reduce((sum, deposit) => sum + deposit.interest, 0),
      count: sorted.length,
    };
  }).sort((a, b) => a.date.localeCompare(b.date));

  const targetDay = days.find((day) => day.isTargetDay);
  const windowStart = days.length > 0 ? days[0].date : target.format("YYYY-MM-DD");
  const windowEnd = days.length > 0 ? days[days.length - 1].date : target.format("YYYY-MM-DD");

  return {
    targetDate: target.format("YYYY-MM-DD"),
    windowStart,
    windowEnd,
    days,
    count: days.reduce((sum, day) => sum + day.count, 0),
    totalAmount: days.reduce((sum, day) => sum + day.amount, 0),
    totalInterest: days.reduce((sum, day) => sum + day.interest, 0),
    sameDayCount: targetDay?.count ?? 0,
    sameDayAmount: targetDay?.amount ?? 0,
    hasAny: days.length > 0,
  };
}
