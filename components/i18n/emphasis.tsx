/**
 * A translated sentence with one value styled on its own ("You saved {amount} on this order"). The whole sentence is translated,
 * so each language puts the value where its word order needs it.
 */
export function Emphasis({ text, name, value, rest, strong }: { text: string; name: string; value: React.ReactNode; rest?: string; strong?: string }) {
  const [before, after = ""] = text.split(`{${name}}`)
  return (
    <>
      <span className={rest}>{before}</span>
      <span className={strong}>{value}</span>
      <span className={rest}>{after}</span>
    </>
  )
}
