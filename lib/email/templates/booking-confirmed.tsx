import { Block, Button, Callout, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Hero, Para, TextLink, Title } from "../ui"

export type BookingConfirmedProps = {
  brand: EmailBrand
  customerName?: string | null
  /** What was booked: "Full grooming", "Table for 4". */
  service: string
  date: string
  time: string
  /** Who it is with, when the shop names someone. */
  with?: string | null
  where: string
  mapUrl?: string | null
  imageUrl?: string | null
  calendarUrl: string
  manageUrl: string
  note?: string | null
  shopAddress: string
}

export const subject = (p: BookingConfirmedProps) => `Booked: ${p.service}, ${p.date} at ${p.time}`

/** A shop → its customer: an appointment, a table or a visit is booked (TanyExpert, TanyEats tables). */
export default function BookingConfirmed(p: BookingConfirmedProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.date} at ${p.time} · ${p.where}`}
      footer={{ reason: `You’re getting this because you booked with ${p.brand.name}. Reply to this email to reach them.`, address: p.shopAddress }}
    >
      {p.imageUrl ? <Hero src={p.imageUrl} alt={p.service} height={240} /> : null}
      <Block>
        <Eyebrow brand={p.brand}>Booking confirmed</Eyebrow>
        <Title>{p.customerName ? `See you soon, ${p.customerName}` : "See you soon"}</Title>
        <Para>
          Your <strong>{p.service}</strong> is booked for <strong>{p.date}</strong> at <strong>{p.time}</strong>.
        </Para>
        {p.note ? <Callout brand={p.brand}>{p.note}</Callout> : null}
        <Button brand={p.brand} href={p.calendarUrl}>
          Add to calendar
        </Button>
      </Block>
      <Divider />
      <Block>
        <Facts
          items={[
            { label: "Date", value: p.date },
            { label: "Time", value: p.time },
            { label: "Booked", value: p.service },
            ...(p.with ? [{ label: "With", value: p.with }] : []),
            {
              label: "Where",
              value: p.mapUrl ? (
                <TextLink brand={p.brand} href={p.mapUrl}>
                  {p.where}
                </TextLink>
              ) : (
                p.where
              ),
            },
          ]}
        />
      </Block>
      <Divider />
      <Block tight tint>
        <Para small muted style={{ margin: 0 }}>
          Plans changed?{" "}
          <TextLink brand={p.brand} href={p.manageUrl}>
            Reschedule or cancel
          </TextLink>
        </Para>
      </Block>
    </EmailShell>
  )
}

BookingConfirmed.PreviewProps = {
  brand: { name: "Rahema Makeover", color: "#9d174d", url: "https://rahema-makeover.tany.in" },
  customerName: "Fathima",
  service: "Bridal trial session",
  date: "Saturday, 28 December",
  time: "11:00 am",
  with: "Rahema",
  where: "Rahema Makeover, Pollachi",
  mapUrl: "https://maps.google.com/?q=Pollachi",
  imageUrl: "https://cdn.tanystaging.in/dealers/rahema-demo/bridal-trial-session-pexels.jpg",
  calendarUrl: "https://rahema-makeover.tany.in/b/K29DQ/calendar.ics",
  manageUrl: "https://rahema-makeover.tany.in/b/K29DQ",
  note: "Please come with clean, moisturised skin and bring a photo of your bridal outfit.",
  shopAddress: "Rahema Makeover, Mahalingapuram, Pollachi 642002",
} satisfies BookingConfirmedProps
