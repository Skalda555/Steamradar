import { localApiUrl } from "./local-catalog"

export async function localApiPost<T>(path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(localApiUrl(path), {
      method: "POST",
      cache: "no-store",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new Error("Lokální API není dostupné. Zkontrolujte připojení k serveru SteamRadar.")
  }
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok) throw new Error(result?.error ?? "Požadavek se nepodařilo dokončit.")
  if (result === null) throw new Error("Lokální API vrátilo nečitelnou odpověď.")
  return result
}

export async function localApiJson<T>(path: string, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(localApiUrl(path), {
      cache: "no-store",
      headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })
  } catch {
    throw new Error("Lokální API není dostupné. Zkontrolujte připojení k serveru SteamRadar.")
  }
  const result = await response.json().catch(() => null) as (T & { error?: string }) | null
  if (!response.ok) throw new Error(result?.error ?? "Požadavek se nepodařilo dokončit.")
  if (result === null) throw new Error("Lokální API vrátilo nečitelnou odpověď.")
  return result
}
