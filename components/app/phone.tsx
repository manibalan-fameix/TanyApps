"use client"

import { createContext, useContext, useSyncExternalStore } from "react"

const QUERY = "(max-width: 767px)"
const subscribe = (onChange: () => void) => {
  const mql = window.matchMedia(QUERY)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

const Guess = createContext(false)

/** `guess`: whether the request came from a phone, so the first paint already has the phone layout and nothing jumps. */
export function PhoneProvider({ guess, children }: { guess: boolean; children: React.ReactNode }) {
  return <Guess.Provider value={guess}>{children}</Guess.Provider>
}

/** Whether the backend shows its phone app layout. Prefer CSS (`max-md:`); use this where a phone needs different elements. */
export function usePhone(): boolean {
  const guess = useContext(Guess)
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => guess)
}
