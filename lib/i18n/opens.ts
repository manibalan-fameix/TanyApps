import { type Translator, msg } from "./translate.ts"

const DAYS: Record<string, string> = { today: msg("today"), tomorrow: msg("tomorrow"), Mon: msg("Mon"), Tue: msg("Tue"), Wed: msg("Wed"), Thu: msg("Thu"), Fri: msg("Fri"), Sat: msg("Sat"), Sun: msg("Sun") }

/** "Opens tomorrow 7 am" from the label lib/hours.ts builds ("tomorrow 7 am", or "later" when the next opening is unknown). */
export function opensText(t: Translator, when: string): string {
  if (when === "later") return t("Opens later")
  const [day = "", ...time] = when.split(" ")
  return t("Opens {when}", { when: [DAYS[day] ? t(DAYS[day]) : day, ...time].join(" ") })
}
