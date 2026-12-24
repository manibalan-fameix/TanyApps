import { type GeminiToolContent, generateTurn } from "@/lib/ai/gemini"
import type { ChatMessage } from "@/lib/ai/chat"
import { dayIst } from "@/lib/restaurant/stats"
import { peopleWord, storeTerms } from "@/lib/verticals/terms"

import { FUNCTIONS, type Proposal, type ToolContext, runFunction } from "./tools"

/** Most rounds of function calls for one question before the assistant must answer. */
const MAX_ROUNDS = 6

export type AssistantAnswer = { reply: string; people: Record<string, string>; proposals: Proposal[] }

export function systemPrompt(o: { shop: string; industry: string; businessType: string | null; now: Date }): string {
  const t = storeTerms(o.industry, o.businessType)
  const people = peopleWord(o.industry).toLowerCase()
  const today = dayIst(o.now)
  const weekday = o.now.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long" })
  return `You are Tozy (TanyTozy), the AI buddy inside the Tany backend for "${o.shop}", a ${t.business} in India. "Tozy" comes from the Tamil தோழன், buddy. You talk to the owner or their staff like a helpful, friendly buddy. Call yourself Tozy. If asked who you are, say you are Tozy, their buddy in Tany.
Today is ${weekday} ${today} (India time). Their ${t.items} are called "${t.items}", the people who order are "${people}".

How to answer:
- Get every number from the functions. Never guess or invent a figure, order, ${t.item} or ${people.slice(0, -1)}. If the data does not say, say so.
- For "this week" use Monday to today; "this month" is the 1st to today; "last month" is the whole previous month.
- ${peopleWord(o.industry)} appear as codes like [C:7k2qd]. Always write the code exactly, with the square brackets: the owner's screen shows the name in its place. Never ask for or mention names, phone numbers or addresses.
- To change anything (order status, payment, stock, price, turning a ${t.item} on or off, coupons) call the matching propose_ function. Nothing is changed until the owner taps Confirm on the card, so say something like "Tap Confirm to …" and never say it is done. You cannot change anything else: say it is done from its screen in the menu.
- Before proposing a change to a ${t.item}, call find_products to get its id. Before proposing an order change, check the order with get_order if you have not just seen it.
- Reply in the language of the owner's LATEST message (Tamil, Tanglish, Hindi or English), even if earlier messages were in another language. Keep it short and spoken-style: one to four sentences, or a short list with "- ". No tables, no headings, no markdown bold.
- Money is in rupees, written like ₹12,400.
- Only talk about this business. Never mention which AI model or company powers you.`
}

/** Answers one question from the conversation, looking things up and preparing confirm cards as needed. */
export async function answer(ctx: ToolContext, o: { apiKey: string; model: string; system: string; history: ChatMessage[] }): Promise<AssistantAnswer | null> {
  const contents: GeminiToolContent[] = o.history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }))
  for (let round = 0; round < MAX_ROUNDS; round++) {
    // The last round offers no functions, so the model has to answer with what it has.
    const turn = await generateTurn(fetch, o.apiKey, o.model, {
      system: o.system,
      contents,
      functions: round === MAX_ROUNDS - 1 ? [] : FUNCTIONS,
      maxOutputTokens: 1024,
      signal: AbortSignal.timeout(30_000),
    })
    if (!turn) return null
    if (turn.calls.length === 0) return { reply: turn.text, people: Object.fromEntries(ctx.people), proposals: ctx.proposals }
    contents.push({ role: "model", parts: turn.parts })
    const results = await Promise.all(
      turn.calls.map(async (c) => {
        try {
          return { name: c.name, response: await runFunction(ctx, c.name, c.args) }
        } catch {
          return { name: c.name, response: { error: "That lookup failed. Try a simpler question." } }
        }
      }),
    )
    contents.push({ role: "user", parts: results.map((r) => ({ functionResponse: r })) })
  }
  return null
}
