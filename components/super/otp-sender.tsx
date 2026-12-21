import type { ReactNode } from "react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { label, num } from "@/lib/super/format"
import type { loadOtpSender } from "@/lib/super/otp-sender"

const PROBLEMS: Record<string, string> = {
  BUSINESS_INACTIVE: "This business is switched off in the WhatsApp service. Activate it there.",
  NOT_CONNECTED: "No WhatsApp number is connected. Connect one in the WhatsApp service.",
  NO_AUTH_TEMPLATE: "There is no approved sign-in code template. Submit one in the WhatsApp service and wait for Meta's approval.",
}
const NO_ANSWER = {
  outdated: "The WhatsApp service needs its next update before it can show the number, template and deliveries here. Sending a test code still works.",
  refused: "The WhatsApp service did not accept Tany's secret, so vendors cannot get codes. Check MESSAGING_SERVICE_SECRET.",
  no_answer: "The WhatsApp service did not answer. Reload in a moment, or send a test code.",
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="max-w-full break-words">{children}</dd>
    </div>
  )
}

/** The number and template every vendor's code goes out from, with how the last week's codes were delivered. */
export function OtpSender({ sender, action }: { sender: Awaited<ReturnType<typeof loadOtpSender>>; action: ReactNode }) {
  if (!sender) {
    return (
      <Alert variant="destructive">
        <AlertTitle>WhatsApp sending is not set up</AlertTitle>
        <AlertDescription>Vendors cannot get codes here until the WhatsApp service is connected.</AlertDescription>
      </Alert>
    )
  }
  const { configured, answer } = sender
  const data = answer.ok ? answer.data : null
  const from = data?.sender ?? configured
  const days = data?.last7Days
  const total = days ? days.sent + days.delivered + days.read + days.failed : 0
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Tany sender
          {data ? <Badge variant={data.ready ? "secondary" : "destructive"}>{data.ready ? "Ready" : "Not sending"}</Badge> : null}
        </CardTitle>
        <CardDescription>Every vendor&rsquo;s code goes out from this one number. Vendors do not need their own.</CardDescription>
        <CardAction>{action}</CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 text-sm">
        {answer.ok ? null : (
          <Alert variant={answer.reason === "refused" ? "destructive" : "default"}>
            <AlertTitle>Sender details are not available</AlertTitle>
            <AlertDescription>{NO_ANSWER[answer.reason]}</AlertDescription>
          </Alert>
        )}
        {data && !data.ready ? (
          <Alert variant="destructive">
            <AlertTitle>Vendors cannot get codes</AlertTitle>
            <AlertDescription>{PROBLEMS[data.problem ?? ""] ?? "The WhatsApp service cannot send codes right now."}</AlertDescription>
          </Alert>
        ) : null}
        {from.startsWith("test-") ? (
          <Alert>
            <AlertTitle>Codes are sent from a test business</AlertTitle>
            <AlertDescription>Fine for testing. Before real vendors use this, connect Tany&rsquo;s own number in the WhatsApp service and switch to it.</AlertDescription>
          </Alert>
        ) : null}
        <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Fact name="Sent by">{from}</Fact>
          {data?.ready ? (
            <>
              <Fact name="WhatsApp number">{data.number ? [data.number.name, data.number.phone].filter(Boolean).join(" · ") : "Could not be read from Meta"}</Fact>
              <Fact name="Template">
                <span className="flex flex-wrap items-center gap-2">
                  {data.template?.name} <Badge variant="secondary">Approved</Badge>
                </span>
              </Fact>
              <Fact name="Display name and quality">{data.number ? `${label(data.number.status)} · ${label(data.number.quality)} quality` : "—"}</Fact>
            </>
          ) : null}
        </dl>
        {data?.ready ? (
          <div className="flex flex-col gap-3 border-t pt-5">
            <p className="text-xs text-muted-foreground">Codes sent from this number in the last 7 days</p>
            {days ? (
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Fact name="Total">{num(total)}</Fact>
                <Fact name="Delivered">{`${num(days.delivered + days.read)} (${num(days.read)} read)`}</Fact>
                <Fact name="No receipt yet">{num(days.sent)}</Fact>
                <Fact name="Failed">
                  <span className={days.failed ? "text-destructive" : undefined}>{num(days.failed)}</span>
                </Fact>
              </dl>
            ) : (
              <p>Delivery counts could not be read.</p>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
