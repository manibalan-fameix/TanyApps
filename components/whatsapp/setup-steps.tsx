import { LinkSquare02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

/** Where a business adds the card Meta charges for its messages. */
const META_BILLING_URL = "https://business.facebook.com/wa/manage/home/"

export function MetaBillingLink() {
  return (
    <a href={META_BILLING_URL} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit")}>
      Open WhatsApp Manager
      <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} data-icon="inline-end" aria-hidden />
    </a>
  )
}

const STEPS = [
  { title: "Connect your number", text: "Sign in to Meta, then choose your business and its WhatsApp number. You can create both there." },
  { title: "Add your payment method in Meta", text: "Meta charges you directly for messages. This is separate from your Tany plan, and Tany never sees your card." },
  { title: "Wait for Meta's review", text: "Tany submits the messages for you. Meta approves each one before it can be sent." },
  { title: "Turn on sending", text: "Customers who agree at checkout then get updates from your number." },
]

export function SetupSteps() {
  return (
    <ol className="grid gap-3">
      {STEPS.map((step, i) => (
        <li key={step.title} className="flex gap-3 text-sm">
          <Badge variant="secondary" aria-hidden className="mt-0.5 w-6 justify-center">{i + 1}</Badge>
          <div>
            <p className="font-medium">{step.title}</p>
            <p className="text-muted-foreground">{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
