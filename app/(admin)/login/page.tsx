import { redirect } from "next/navigation"



import { DealerLoginForm } from "@/components/auth/dealer-login-form"
import { Button } from "@/components/ui/button"
import { copy } from "@/lib/copy"
import { isAuthConfigured } from "@/lib/auth"
import { getDealerContext } from "@/lib/auth/context"
import { openDevDemo } from "@/lib/auth/actions"
import { isDevBypassEnabled } from "@/lib/auth/dev-bypass"
import { getFirebaseWebConfig } from "@/lib/auth/firebase"
import { safeNext } from "@/lib/core/login/ticket"
import { defaultLocalLoginEmail, isLocalPasswordLoginEnabled } from "@/lib/auth/local-login"

export const metadata = { title: copy.auth.signInTitle }
// Reads env and session at request time; never prerender.
export const dynamic = "force-dynamic"

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  // Where to go after signing in, such as the Tany Connect approval page. Only a path on this site.
  const wanted = safeNext((await searchParams).next)
  const next = wanted === "/" ? "/dashboard" : wanted
  const configured = isAuthConfigured()
  const firebaseConfig = getFirebaseWebConfig()
  const bypass = isDevBypassEnabled()
  const localPassword = isLocalPasswordLoginEnabled()
  // Only a user who already has a dealership skips login; an unfinished sign-up stays here and signs up.
  if (configured && (await getDealerContext()).status === "ok") redirect(next)

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <DealerLoginForm next={next} config={configured ? firebaseConfig : null} localEmail={localPassword ? defaultLocalLoginEmail() : undefined} />
        {bypass ? (
          <form action={openDevDemo}>
            <Button type="submit" variant="outline" className="h-11 w-full text-base">
              Open the demo dealer
            </Button>
          </form>
        ) : null}
        {bypass ? (
          <p className="text-center text-sm text-muted-foreground">{copy.auth.devBypass}</p>
        ) : (
          !configured && <p className="text-center text-sm text-muted-foreground">{copy.auth.notConfigured}</p>
        )}
      </div>
    </main>
  )
}
