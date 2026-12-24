"use client"

// One automation on its own page, built like the admin side's automation builder: numbered steps (Name, Trigger, Reply, Review,
// Publish) on the left and the WhatsApp Preview on the right. The shop's own automations are keyword replies; Tany's built-in
// answers keep their trigger, and the owner changes their words or switches them off.
import { ArrowLeft01Icon, ArrowRight01Icon, PlayIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { saveBotSettingsAction, saveRuleAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { PageHeader } from "@/components/admin/page-header"
import { SwitchRow } from "@/components/admin/switch-row"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { triggerOptions } from "@/lib/tany-whatsapp/automations/model"
import { toast } from "@/lib/toast"
import { type BuiltIn, MAX_REPLY, MENU_TITLE_MAX, type WhatsAppBotSettings, checkRule } from "@/lib/whatsapp/bot-brain"
import { BotPreview, type PreviewRule } from "./bot-preview"

const STEPS = ["Name", "Trigger", "Reply", "Review", "Publish"]
const ROOT = "/whatsapp/bot"

type Props = {
  shopName: string
  disabled: boolean
} & (
  | { kind: "custom"; rule: PreviewRule }
  | { kind: "builtIn"; builtIn: BuiltIn; settings: WhatsAppBotSettings; placeholder: string | null; hours: string | null; inMenu: boolean }
)

export function BotBuilder(props: Props) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [pending, start] = useTransition()
  const custom = props.kind === "custom"

  // The shop's own automation.
  const [rule, setRule] = useState<PreviewRule>(custom ? props.rule : { name: "", keywords: [], reply: "", menuTitle: "", enabled: true })
  const [keywords, setKeywords] = useState(custom ? props.rule.keywords.join(", ") : "")
  const [inMenu, setInMenu] = useState(custom ? props.rule.menuTitle.trim() !== "" : false)
  const draftRule: PreviewRule = { ...rule, keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean), menuTitle: inMenu ? rule.menuTitle : "" }

  // A built-in answer.
  const b = custom ? null : props.builtIn
  const [text, setText] = useState(!custom && b?.text ? props.settings[b.text] : "")
  const [on, setOn] = useState(!custom && b?.setting ? props.settings[b.setting] : true)
  // The preview shows this automation, so the away message stays out of it unless this is the away message.
  const settingsDraft: Partial<WhatsAppBotSettings> = b
    ? { ...(b.key !== "away" ? { awayEnabled: false } : {}), ...(b.text ? { [b.text]: text } : {}), ...(b.setting ? { [b.setting]: true } : {}) }
    : { awayEnabled: false }

  const name = custom ? rule.name : (b?.name ?? "")
  const issue = custom ? (!rule.name.trim() ? "Give the automation a name." : checkRule(draftRule)) : null

  const save = (publish: boolean) =>
    start(async () => {
      if (custom) {
        if (issue) return void toast.error(issue)
        const result = await saveRuleAction({ ...draftRule, enabled: publish })
        if (!result.ok) return void toast.error(result.error)
        toast.success(publish ? "Published. It answers customers now." : "Saved as a draft. Publish it when ready.")
        if (publish) router.push(ROOT)
        else if (!rule.id) router.replace(`${ROOT}/${result.id}`)
        else router.refresh()
        return
      }
      if (!b) return
      const patch: Partial<WhatsAppBotSettings> = { ...(b.text ? { [b.text]: text } : {}), ...(b.setting ? { [b.setting]: publish ? true : on } : {}) }
      const result = await saveBotSettingsAction(patch)
      if (!result.ok) return void toast.error(result.error)
      toast.success(publish ? "Published. It answers customers now." : "Saved.")
      if (publish) router.push(ROOT)
      else router.refresh()
    })

  const next = () => {
    if (custom && step === 2 && issue) return void toast.error(issue)
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  const trigger = custom ? triggerOptions["keyword.matched"] : triggerOptions[b!.trigger]
  const condition = custom ? null : b!.condition
  const shownKeywords = custom ? draftRule.keywords : b!.keywords
  const menuNote = custom ? (inMenu && rule.menuTitle.trim() ? `Also in the menu as "${rule.menuTitle.trim()}"` : null) : !custom && props.inMenu ? "Also a choice in the menu" : null
  const replyLine = custom ? rule.reply : b!.text ? text || (props.kind === "builtIn" ? props.placeholder : "") || "" : `Tany's answer: ${b!.description}`

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <Link href={ROOT} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" />
        Back to automations
      </Link>
      <PageHeader title={name || "New automation"} detail={custom ? (rule.id ? (rule.enabled ? "Published" : "Draft") : "New automation") : on ? "On" : "Off"} />

      <nav aria-label="Builder progress">
        <ol className="flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <li key={s}>
              <Button size="sm" variant={i === step ? "default" : "outline"} aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>
                {i < step ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" /> : `${i + 1}`} {s}
              </Button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        <Card>
          <CardContent>
            <FieldGroup className="grid form-grid">
              <h2 className="type-section form-wide">{STEPS[step]}</h2>

              {step === 0 ? (
                custom ? (
                  <Field className="form-wide">
                    <FieldLabel htmlFor="auto-name">Automation name</FieldLabel>
                    <Input id="auto-name" maxLength={60} placeholder="Delivery area" value={rule.name} disabled={props.disabled} onChange={(e) => setRule({ ...rule, name: e.target.value })} />
                    <FieldDescription>Only you see it. Editing a published automation saves it as a draft until you publish again.</FieldDescription>
                  </Field>
                ) : (
                  <Field className="form-wide">
                    <FieldLabel htmlFor="auto-name">Automation name</FieldLabel>
                    <Input id="auto-name" value={b!.name} disabled />
                    <FieldDescription>One of Tany&apos;s built-in answers. {b!.description}</FieldDescription>
                  </Field>
                )
              ) : null}

              {step === 1 ? (
                <>
                  <Field className="form-wide">
                    <FieldLabel>When should this run?</FieldLabel>
                    <p className="text-sm">{trigger}{condition ? ` · ${condition}` : ""}</p>
                  </Field>
                  {custom ? (
                    <>
                      <Field className="form-wide">
                        <FieldLabel htmlFor="auto-keywords">Keywords</FieldLabel>
                        <Input id="auto-keywords" value={keywords} placeholder="delivery, do you deliver, home delivery" disabled={props.disabled} onChange={(e) => setKeywords(e.target.value)} />
                        <FieldDescription>Separate keywords with commas. Matching ignores letter case, and any language works as customers type it.</FieldDescription>
                      </Field>
                      <SwitchRow className="form-wide" id="auto-menu" label="Also a choice in the menu" hint="Customers can tap it in the welcome menu. Up to five of your automations show there." checked={inMenu} disabled={props.disabled} onChange={setInMenu} />
                      {inMenu ? (
                        <Field className="form-wide">
                          <FieldLabel htmlFor="auto-menu-title">Menu title</FieldLabel>
                          <Input id="auto-menu-title" maxLength={MENU_TITLE_MAX} value={rule.menuTitle} placeholder={rule.name || "Delivery area"} disabled={props.disabled} onChange={(e) => setRule({ ...rule, menuTitle: e.target.value })} />
                        </Field>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {b!.keywords.length ? (
                        <Field className="form-wide">
                          <FieldLabel>Keywords</FieldLabel>
                          <div className="flex flex-wrap gap-1.5">
                            {b!.keywords.map((k) => <Badge key={k} variant="secondary">{k}</Badge>)}
                          </div>
                          <FieldDescription>Built in, in English, Tamil and Hindi as customers type them. {props.kind === "builtIn" && props.inMenu ? "It is also a choice in the menu." : ""}</FieldDescription>
                        </Field>
                      ) : null}
                      {b!.key === "away" ? (
                        <p className="form-wide text-sm text-muted-foreground">{props.kind === "builtIn" && props.hours ? `Your hours: ${props.hours}.` : "Set your business hours in Settings first, so the bot knows when you are closed."}</p>
                      ) : null}
                    </>
                  )}
                </>
              ) : null}

              {step === 2 ? (
                custom ? (
                  <Field className="form-wide">
                    <FieldLabel htmlFor="auto-reply">Send text message</FieldLabel>
                    <Textarea id="auto-reply" rows={6} maxLength={MAX_REPLY} value={rule.reply} disabled={props.disabled} onChange={(e) => setRule({ ...rule, reply: e.target.value })} />
                    <FieldDescription>Sent with a Menu button. Put a word between *stars* to make it bold.</FieldDescription>
                  </Field>
                ) : b!.text ? (
                  <Field className="form-wide">
                    <FieldLabel htmlFor="auto-reply">Send text message</FieldLabel>
                    <Textarea id="auto-reply" rows={5} maxLength={MAX_REPLY} value={text} placeholder={props.kind === "builtIn" ? (props.placeholder ?? "") : ""} disabled={props.disabled} onChange={(e) => setText(e.target.value)} />
                    <FieldDescription>Leave it empty to use Tany&apos;s wording, shown in grey.{b!.key === "welcome" ? " The menu of choices is added under it." : ""}</FieldDescription>
                  </Field>
                ) : (
                  <p className="form-wide text-sm text-muted-foreground">Tany writes this answer from your shop&apos;s own details, so it is always up to date. {b!.description}</p>
                )
              ) : null}

              {step === 2 && !custom && b!.setting ? (
                <SwitchRow className="form-wide" id="auto-on" label="Answer with this" checked={on} disabled={props.disabled} onChange={setOn} />
              ) : null}

              {step === 3 ? (
                <div className="form-wide grid gap-3 text-sm">
                  <p className="font-semibold">{name || "Untitled automation"}</p>
                  <p><strong>WHEN</strong> {trigger}{shownKeywords.length ? `: ${shownKeywords.slice(0, 8).join(", ")}${shownKeywords.length > 8 ? "…" : ""}` : ""}</p>
                  <p><strong>IF</strong> {condition ?? "No additional conditions"}</p>
                  <p className="whitespace-pre-line"><strong>THEN</strong> Send text message: {replyLine || "Nothing written yet"}</p>
                  {menuNote ? <p className="text-muted-foreground">{menuNote}</p> : null}
                  <p className="text-muted-foreground">Automations only answer new messages. Their answers show on the Chats tab.</p>
                </div>
              ) : null}

              {step === 4 ? (
                <div className="form-wide grid justify-items-start gap-3">
                  <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-8 text-primary" />
                  <p className="font-semibold">Ready to publish?</p>
                  <p className="text-sm text-muted-foreground">Publishing turns this automation on. It answers customers once your WhatsApp number is connected and the main auto-reply switch is on.</p>
                  <Button disabled={props.disabled || pending} onClick={() => save(true)}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />{pending ? "Publishing..." : "Publish automation"}</Button>
                </div>
              ) : null}

              <div className="form-wide flex flex-wrap justify-between gap-3 border-t pt-5">
                <Link href={ROOT} className={buttonVariants({ variant: "ghost" })}>Cancel editing</Link>
                <div className="flex flex-wrap gap-2">
                  {!props.disabled ? <Button variant="outline" disabled={pending} onClick={() => save(false)}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{custom ? "Save draft" : "Save"}</Button> : null}
                  {step > 0 ? <Button variant="outline" onClick={() => setStep((s) => s - 1)}><HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="inline-start" />Back</Button> : null}
                  {step < STEPS.length - 1 ? <Button onClick={next}>Continue<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" /></Button> : null}
                </div>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>
        <aside className="min-w-0 lg:sticky lg:top-20">
          <BotPreview
            shopName={props.shopName}
            title={name || "Your automation"}
            sample={custom ? draftRule.keywords[0] || undefined : b!.sample}
            settings={settingsDraft}
            rule={custom ? draftRule : undefined}
            closed={!custom && b!.key === "away"}
          />
        </aside>
      </div>
    </div>
  )
}
