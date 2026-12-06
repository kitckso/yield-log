import { useEffect, useMemo, useState } from "react";
import { Badge, Group, Text, UnstyledButton } from "@mantine/core";
import { IconAlertCircle, IconCalendarStats, IconChevronRight } from "@tabler/icons-react";
import dayjs from "dayjs";
import { formatMoney } from "../lib/money";
import { buildNearbyMaturity, type NearbyMaturity } from "../lib/nearbyMaturity";
import NearbyMaturityModal from "./NearbyMaturityModal";
import type { DepositWithBank } from "../types";

/** "loading" means the deposits query has not settled, so zero would be a guess. */
export type NearbyMaturityStatus = "loading" | "ready" | "error";

interface NearbyMaturityFieldProps {
  endDate: Date | null;
  /** Raw deposit list. Omit while it is unavailable; the field then stays hidden. */
  deposits?: DepositWithBank[];
  /** Omit while the deposit query is still settling. */
  status?: NearbyMaturityStatus;
  /** In 編輯, the row being changed is not its own neighbour. */
  excludeDepositId?: string;
}

/** The span the total covers, e.g. "11月1日 – 11月20日". */
function rangeLabel(nearby: NearbyMaturity): string {
  const start = dayjs(nearby.windowStart);
  const end = dayjs(nearby.windowEnd);
  if (start.isSame(end, "day")) return start.format("M月D日");
  const sameYear = start.year() === end.year();
  const fmt = (day: dayjs.Dayjs) => (sameYear ? day.format("M月D日") : day.format("YYYY年M月D日"));
  return `${fmt(start)} – ${fmt(end)}`;
}

/**
 * The 附近到期 summary under the 到期日期 field. The button shows a tight ±1
 * view (nearest before/after) with its own range and total; the popup widens to
 * ±2 for the full picture. Read-only detail, never a calendar.
 */
export default function NearbyMaturityField({
  endDate,
  // Optional on purpose: a hot-reloaded parent that has not picked up the new
  // props yet must leave the field hidden, not crash the form.
  deposits = [],
  status = "loading",
  excludeDepositId,
}: NearbyMaturityFieldProps) {
  const [opened, setOpened] = useState(false);

  // The DateInput hands over local midnight, so formatting it keeps the day the
  // user picked instead of shifting it through UTC.
  const targetDate = endDate ? dayjs(endDate).format("YYYY-MM-DD") : null;

  // The summary keeps a tight ±1 view; the popup widens to ±2 for detail.
  const nearby = useMemo(
    () =>
      targetDate
        ? {
            summary: buildNearbyMaturity(deposits, targetDate, {
              excludeId: excludeDepositId,
              beforeCount: 1,
              afterCount: 1,
            }),
            detail: buildNearbyMaturity(deposits, targetDate, {
              excludeId: excludeDepositId,
              beforeCount: 2,
              afterCount: 2,
            }),
          }
        : null,
    [deposits, targetDate, excludeDepositId],
  );

  // A changed date makes any open popup describe the old one.
  useEffect(() => {
    setOpened(false);
  }, [targetDate]);

  if (!endDate || !nearby || status === "loading") return null;

  if (status === "error") {
    return (
      <Group gap={6} px={4} wrap="nowrap">
        <IconAlertCircle size={14} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          附近存款資料暫時無法載入
        </Text>
      </Group>
    );
  }

  if (!nearby.summary.hasAny) {
    return (
      <Group gap={6} px={4} wrap="nowrap">
        <IconCalendarStats size={14} color="var(--mantine-color-dimmed)" />
        <Text size="xs" c="dimmed">
          附近沒有其他到期存款
        </Text>
      </Group>
    );
  }

  return (
    <>
      <UnstyledButton
        onClick={() => setOpened(true)}
        aria-label="查看到期日附近存款"
        style={{
          display: "block",
          width: "100%",
          textAlign: "left",
          padding: "8px 12px",
          border: "1px solid var(--mantine-color-default-border)",
          borderRadius: "var(--mantine-radius-md)",
          backgroundColor: "var(--mantine-color-body)",
        }}
      >
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap={8} wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
            <IconCalendarStats
              size={18}
              color="var(--mantine-color-teal-6)"
              style={{ flexShrink: 0 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Group gap={6} wrap="nowrap">
                <Text size="xs" c="dimmed" fw={500}>
                  附近到期存款 · {rangeLabel(nearby.summary)}
                </Text>
                {nearby.summary.sameDayCount > 0 && (
                  <Badge size="xs" variant="light" color="orange" radius="sm">
                    同日 {nearby.summary.sameDayCount} 筆
                  </Badge>
                )}
              </Group>
              <Text size="sm" fw={700}>
                合共 {formatMoney(nearby.summary.totalAmount)}
              </Text>
            </div>
          </Group>
          <IconChevronRight
            size={16}
            color="var(--mantine-color-dimmed)"
            style={{ flexShrink: 0 }}
          />
        </Group>
      </UnstyledButton>

      <NearbyMaturityModal
        opened={opened}
        onClose={() => setOpened(false)}
        nearby={nearby.detail}
      />
    </>
  );
}
