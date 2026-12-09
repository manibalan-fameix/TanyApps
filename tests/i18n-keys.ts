import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

const ROOT = path.resolve(import.meta.dirname, "..")

const sources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) ? [p] : []
  })

/** Every English sentence the app asks to have translated: t("..."), t.n(count, "...", "...") and msg("..."). */
export function usedKeys(): Set<string> {
  const keys = new Set<string>()
  for (const file of ["app", "components", "lib"].flatMap((d) => sources(path.join(ROOT, d)))) {
    const text = fs.readFileSync(file, "utf8")
    // Other files use `t` for their own things; only files that use the translator are read.
    if (!/i18n[\/](translate|server|i18n-provider|request-label)|[.][\/]translate[.]ts/.test(text)) continue
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    const add = (node: ts.Node | undefined) => {
      if (node && ts.isStringLiteralLike(node)) keys.add(node.text)
    }
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const name = node.expression.getText(tree)
        if (name === "t" || name === "msg") add(node.arguments[0])
        if (name === "t.n") node.arguments.slice(1, 3).forEach(add)
      }
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  return keys
}
