export const RMB_RATE_SCHEDULE = {
  timezone: 'Asia/Jakarta',
  weekdays: [1, 2, 3, 4, 5],
  times: ['09:00', '11:00', '14:00'],
} as const;

export const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const SOURCE_MAX_AGE = 72 * 60 * MINUTE;
const slotMinutes = RMB_RATE_SCHEDULE.times.map(
  (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
);
const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const jakarta = new Intl.DateTimeFormat('en-GB', {
  timeZone: RMB_RATE_SCHEDULE.timezone,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function localMinute(now: Date) {
  const parts = jakarta.formatToParts(now);
  const weekday = weekdayNames.indexOf(
    parts.find((p) => p.type === 'weekday')?.value ?? '',
  );
  const minute =
    Number(parts.find((p) => p.type === 'hour')?.value) * 60 +
    Number(parts.find((p) => p.type === 'minute')?.value);
  return {
    weekday,
    minute,
    startedAt: Math.floor(now.getTime() / MINUTE) * MINUTE,
  };
}

export function isJakartaWeekday(now: Date) {
  return localMinute(now).weekday < 5;
}

export function primarySlotAt(now: Date) {
  const { weekday, minute, startedAt } = localMinute(now);
  return weekday < 5 && slotMinutes.includes(minute)
    ? new Date(startedAt)
    : null;
}

export function futurePrimarySlotCount(now: Date, endsAt: Date) {
  const { weekday, minute, startedAt } = localMinute(now);
  const midnight = startedAt - minute * MINUTE;
  // Jakarta has no DST in operating periods. Count each weekday's occurrences
  // in the half-open period in constant time, including slots later today.
  let count = 0;
  for (let day = 0; day < 7; day++) {
    if ((weekday + day) % 7 >= 5) continue;
    for (const slot of slotMinutes) {
      const first = midnight + day * DAY + slot * MINUTE;
      const next = first > now.getTime() ? first : first + 7 * DAY;
      count += Math.max(0, Math.ceil((endsAt.getTime() - next) / (7 * DAY)));
    }
  }
  return count;
}
