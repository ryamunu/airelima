export type DailyPoint = { date: string; value: number }
export type TrendPoint = DailyPoint & { position: number }

const dayMs = 86_400_000
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs

// Dates are sorted ISO calendar dates. Positions reflect elapsed days.
export function splitDailyTrend(days: DailyPoint[]): TrendPoint[][] {
  if (!days.length) return []
  const first = dayNumber(days[0].date)
  const span = dayNumber(days[days.length - 1].date) - first
  const segments: TrendPoint[][] = []
  let previous = first
  for (const day of days) {
    const current = dayNumber(day.date)
    if (!segments.length || current - previous > 1) segments.push([])
    segments[segments.length - 1].push({ ...day, position: span ? (current - first) / span : 0.5 })
    previous = current
  }
  return segments
}
