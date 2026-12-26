import type { CalendarDay } from "@/api/types";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

export interface ReadingCalendarProps {
  calendar: CalendarDay[];
  year: number;
  onYearChange: (year: number) => void;
  activeDays: number;
  totalMinutes: number;
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;
const MONTH_NAMES = [
  "1月",
  "2月",
  "3月",
  "4月",
  "5月",
  "6月",
  "7月",
  "8月",
  "9月",
  "10月",
  "11月",
  "12月",
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function formatReadingDuration(seconds: number): string {
  if (seconds <= 0) return "0 分钟";
  if (seconds < 60) return "不足 1 分钟";
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} 分钟`;
  if (minutes === 0) return `${hours} 小时`;
  return `${hours} 小时 ${minutes} 分钟`;
}

function getIntensityLevel(durationSeconds: number): 0 | 1 | 2 | 3 | 4 {
  if (durationSeconds <= 0) return 0;
  if (durationSeconds < 900) return 1; // < 15m
  if (durationSeconds < 1800) return 2; // 15–30m
  if (durationSeconds < 3600) return 3; // 30–60m
  return 4; // >= 60m
}

const MONTH_CELL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-ink-dark/[0.04] text-ink-dark/70 hover:bg-ink-dark/[0.09]",
  1: "bg-[#F5DFD6] text-ink-dark hover:bg-[#EDD0C4]",
  2: "bg-[#E5B8A8] text-ink-dark hover:bg-[#DDA895]",
  3: "bg-[#C87E73] text-white hover:bg-[#BA6F64]",
  4: "bg-[#A64D4D] text-white hover:bg-[#934242]",
};

const HEATMAP_CELL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-ink-dark/[0.06]",
  1: "bg-[#F5DFD6]",
  2: "bg-[#E5B8A8]",
  3: "bg-[#C87E73]",
  4: "bg-[#A64D4D]",
};

interface HeatmapCell {
  dateKey: string;
  monthIndex: number;
  day: number;
  inYear: boolean;
}

interface HeatmapWeek {
  key: string;
  label: string;
  days: HeatmapCell[];
}

function buildYearHeatmap(year: number): HeatmapWeek[] {
  const jan1 = new Date(year, 0, 1);
  const startOffset = (jan1.getDay() + 6) % 7; // Monday = 0
  const cursor = new Date(year, 0, 1 - startOffset);
  const dec31 = new Date(year, 11, 31);
  const weeks: HeatmapWeek[] = [];

  while (cursor <= dec31) {
    const weekKey = formatDateKey(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate(),
    );
    const days: HeatmapCell[] = [];
    let label = "";

    for (let d = 0; d < 7; d += 1) {
      const cy = cursor.getFullYear();
      const cm = cursor.getMonth();
      const cd = cursor.getDate();
      const inYear = cy === year;
      if (inYear && cd === 1) {
        label = MONTH_NAMES[cm] ?? "";
      }
      days.push({
        dateKey: formatDateKey(cy, cm, cd),
        monthIndex: cm,
        day: cd,
        inYear,
      });
      cursor.setDate(cursor.getDate() + 1);
    }

    weeks.push({ key: weekKey, label, days });
  }

  return weeks;
}

export default function ReadingCalendar({
  calendar,
  year,
  onYearChange,
  activeDays,
  totalMinutes,
}: ReadingCalendarProps) {
  const now = new Date();
  const [viewMonth, setViewMonth] = useState<number>(() =>
    now.getFullYear() === year ? now.getMonth() : 0,
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(() => {
    const latest = calendar.reduce<string | null>(
      (acc, item) => (!acc || item.date > acc ? item.date : acc),
      null,
    );
    if (latest) return latest;
    if (now.getFullYear() === year) {
      return formatDateKey(year, now.getMonth(), now.getDate());
    }
    return null;
  });

  const dayMap = useMemo(() => {
    const map = new Map<string, CalendarDay>();
    for (const entry of calendar) {
      map.set(entry.date, entry);
    }
    return map;
  }, [calendar]);

  const monthSlots = useMemo(() => {
    const firstWeekday = (new Date(year, viewMonth, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, viewMonth + 1, 0).getDate();
    const slots: Array<
      | { kind: "empty"; key: string }
      | { kind: "day"; key: string; dateKey: string; day: number }
    > = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      slots.push({ kind: "empty", key: `pad-${year}-${viewMonth}-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateKey = formatDateKey(year, viewMonth, d);
      slots.push({ kind: "day", key: dateKey, dateKey, day: d });
    }
    return slots;
  }, [year, viewMonth]);

  const heatmapWeeks = useMemo(() => buildYearHeatmap(year), [year]);

  const todayKey = formatDateKey(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );

  const selectedEntry = selectedDate ? dayMap.get(selectedDate) : undefined;

  function handlePrevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      onYearChange(year - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      onYearChange(year + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleHeatmapClick(dateKey: string, monthIndex: number) {
    setSelectedDate(dateKey);
    setViewMonth(monthIndex);
  }

  return (
    <section
      aria-label="读书日历"
      className="rounded-2xl border border-ink-dark/10 bg-white/95 p-5 shadow-sm md:p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink-dark">读书日历</h2>
          <p className="mt-0.5 text-xs text-ink-dark/55">
            {year} 年累计活跃 {activeDays} 天 · 总时长{" "}
            {formatReadingDuration(totalMinutes * 60)}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-ink-dark/50">
          <span>少</span>
          {([0, 1, 2, 3, 4] as const).map((level) => (
            <span
              key={`legend-${level}`}
              aria-hidden="true"
              className={`h-3 w-3 rounded-[2px] ${HEATMAP_CELL_STYLES[level]}`}
            />
          ))}
          <span>多</span>
        </div>
      </div>

      {/* Month Calendar View */}
      <div className="rounded-xl border border-ink-dark/10 bg-xuan-paper/50 p-4">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            aria-label="上个月"
            onClick={handlePrevMonth}
            className="rounded-lg border border-ink-dark/15 bg-white px-2.5 py-1 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
          >
            ← 上月
          </button>
          <span className="text-sm font-medium text-ink-dark">
            {year} 年 {viewMonth + 1} 月
          </span>
          <button
            type="button"
            aria-label="下个月"
            onClick={handleNextMonth}
            className="rounded-lg border border-ink-dark/15 bg-white px-2.5 py-1 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
          >
            下月 →
          </button>
        </div>

        <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-dark/50">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {monthSlots.map((slot) => {
            if (slot.kind === "empty") {
              return <div key={slot.key} className="h-9" aria-hidden="true" />;
            }
            const entry = dayMap.get(slot.dateKey);
            const seconds = entry?.duration_seconds ?? 0;
            const mins = Math.round(seconds / 60);
            const pages = entry?.pages_read ?? 0;
            const level = getIntensityLevel(seconds);
            const isSelected = selectedDate === slot.dateKey;
            const isToday = slot.dateKey === todayKey;

            return (
              <button
                key={slot.key}
                type="button"
                aria-pressed={isSelected}
                aria-label={
                  entry
                    ? `${slot.dateKey}，阅读 ${mins} 分钟，${pages} 页`
                    : `${slot.dateKey}，无阅读记录`
                }
                title={
                  entry
                    ? `${slot.dateKey} · ${mins} 分钟 · ${pages} 页`
                    : `${slot.dateKey} · 无阅读记录`
                }
                onClick={() => setSelectedDate(slot.dateKey)}
                className={`flex h-9 flex-col items-center justify-center rounded-lg text-xs font-medium transition ${
                  MONTH_CELL_STYLES[level]
                } ${
                  isSelected
                    ? "ring-2 ring-ink-dark ring-offset-1 ring-offset-xuan-paper"
                    : isToday
                      ? "ring-1 ring-warm-red"
                      : ""
                }`}
              >
                <span>{slot.day}</span>
                {entry && (
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 h-1 w-1 rounded-full ${
                      level >= 3 ? "bg-white/90" : "bg-warm-red"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Day Details */}
        <div
          data-testid="calendar-day-detail"
          className="mt-4 rounded-xl border border-ink-dark/10 bg-white p-3.5 text-sm"
        >
          {selectedDate ? (
            selectedEntry ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink-dark">
                    {selectedDate}
                  </span>
                  <div className="flex items-center gap-3 text-xs text-ink-dark/65">
                    <span>
                      时长：
                      {formatReadingDuration(selectedEntry.duration_seconds)}
                    </span>
                    <span>翻阅：{selectedEntry.pages_read} 页</span>
                  </div>
                </div>
                {selectedEntry.books.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-xs text-ink-dark/50">阅读书目：</span>
                    {selectedEntry.books.map((book) => (
                      <Link
                        key={book.book_id}
                        to={`/reader/${book.book_id}`}
                        className="rounded-full bg-warm-red/10 px-2.5 py-0.5 text-xs text-warm-red transition hover:bg-warm-red/20"
                      >
                        《{book.title}》
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-ink-dark/55">
                <span className="font-medium text-ink-dark/80">
                  {selectedDate}
                </span>
                <span className="text-xs">这一天还没有阅读记录</span>
              </div>
            )
          ) : (
            <p className="text-xs text-ink-dark/50">
              点击任意日期查看当天阅读详情
            </p>
          )}
        </div>
      </div>

      {/* Annual 53-week Heatmap */}
      <div className="mt-5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-medium text-ink-dark/80">年度热力图</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="上一年"
              onClick={() => onYearChange(year - 1)}
              className="rounded border border-ink-dark/15 px-2 py-0.5 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
            >
              ←
            </button>
            <span className="min-w-[3.5rem] text-center text-xs font-medium text-ink-dark">
              {year} 年
            </span>
            <button
              type="button"
              aria-label="下一年"
              onClick={() => onYearChange(year + 1)}
              className="rounded border border-ink-dark/15 px-2 py-0.5 text-xs text-ink-dark/70 transition hover:border-warm-red/40 hover:text-warm-red"
            >
              →
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex flex-col gap-1">
            {/* Month labels row */}
            <div className="flex gap-1 pl-6 text-[10px] text-ink-dark/55">
              {heatmapWeeks.map((week) => (
                <div
                  key={`lbl-${week.key}`}
                  className="relative h-4 w-3 shrink-0 overflow-visible"
                >
                  {week.label && (
                    <span className="absolute left-0 top-0 whitespace-nowrap leading-4">
                      {week.label}
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex gap-1">
              {/* Weekday axis labels */}
              <div className="mr-1 grid grid-rows-7 gap-1 text-[10px] leading-3 text-ink-dark/40">
                <span className="h-3">一</span>
                <span className="h-3" />
                <span className="h-3">三</span>
                <span className="h-3" />
                <span className="h-3">五</span>
                <span className="h-3" />
                <span className="h-3">日</span>
              </div>

              {/* 53-week columns */}
              {heatmapWeeks.map((week) => (
                <div key={week.key} className="grid shrink-0 grid-rows-7 gap-1">
                  {week.days.map((cell) => {
                    if (!cell.inYear) {
                      return (
                        <div
                          key={cell.dateKey}
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                      );
                    }
                    const entry = dayMap.get(cell.dateKey);
                    const seconds = entry?.duration_seconds ?? 0;
                    const mins = Math.round(seconds / 60);
                    const pages = entry?.pages_read ?? 0;
                    const level = getIntensityLevel(seconds);
                    const isSelected = selectedDate === cell.dateKey;
                    const tooltip = `${cell.dateKey} · ${mins} 分钟 · ${pages} 页`;

                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        title={tooltip}
                        aria-label={tooltip}
                        onClick={() =>
                          handleHeatmapClick(cell.dateKey, cell.monthIndex)
                        }
                        className={`h-3 w-3 rounded-[2px] transition hover:opacity-80 ${
                          HEATMAP_CELL_STYLES[level]
                        } ${isSelected ? "ring-1 ring-ink-dark" : ""}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
