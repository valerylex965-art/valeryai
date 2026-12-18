import { useEffect, useSyncExternalStore } from "react";

import type { Brand, ConsentId, LanguageCode, Persona } from "./brain-schema";

export type VehicleProvider = "smartcar" | "highmobility" | "homeassistant";

export interface VehicleLink {
  provider: VehicleProvider;
  authorizeUrl: string;
  clientId: string;
  scope: string;
  webhookUrl: string;
  token: string;
}

export interface ConsentLink {
  middlewareUrl: string;
  scopes: string;
  granted: boolean;
  grantedAt: string;
}

export interface AuditEntry {
  at: string;
  event: string;
}

export type StoragePath = "Downloads" | "SD Card" | "Documents";

export interface Vault {
  persona: Persona;
  language: LanguageCode;
  storagePath: StoragePath;
  keys: { openrouter: string; fal: string; lelapa: string; elevenlabs: string };
  portraits: Record<Persona, string>;
  vehicles: Record<Brand, VehicleLink>;
  consents: Record<ConsentId, ConsentLink>;
  audit: AuditEntry[];
}

export const SMARTCAR_AUTHORIZE_URL = "https://connect.smartcar.com/oauth/authorize";

const vehicle = (): VehicleLink => ({
  provider: "smartcar",
  authorizeUrl: SMARTCAR_AUTHORIZE_URL,
  clientId: "",
  scope: "read_vehicle_info read_location control_security",
  webhookUrl: "",
  token: "",
});

const consent = (scopes: string): ConsentLink => ({
  middlewareUrl: "",
  scopes,
  granted: false,
  grantedAt: "",
});

export const DEFAULT_VAULT: Vault = {
  persona: "valery",
  language: "en-ZA",
  storagePath: "Downloads",
  keys: { openrouter: "", fal: "", lelapa: "", elevenlabs: "" },
  portraits: { valery: "", lex: "" },
  vehicles: { bmw: vehicle(), mercedes: vehicle(), vw: vehicle() },
  consents: {
    stitch: consent("accounts balances transactions"),
    ozow: consent("payments"),
    bank: consent("accounts balances"),
    cipc: consent("company_search director_search"),
  },
  audit: [],
};

const STORAGE_KEY = "apex-sovereign-vault-v1";
let current: Vault = DEFAULT_VAULT;
let hydrated = false;
const listeners = new Set<() => void>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Saved values win, defaults fill anything a saved copy is missing. */
function merge<T>(base: T, saved: unknown): T {
  if (!isRecord(base) || !isRecord(saved)) {
    return saved !== undefined && typeof saved === typeof base && Array.isArray(saved) === Array.isArray(base)
      ? (saved as T)
      : base;
  }
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(base)) out[key] = merge(base[key], saved[key]);
  return out as T;
}

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) current = merge(DEFAULT_VAULT, JSON.parse(raw));
  } catch {
    current = DEFAULT_VAULT;
  }
  listeners.forEach((listener) => listener());
}

export function updateVault(change: (vault: Vault) => Vault) {
  current = change(current);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Storage full or blocked: the session still works, it just will not persist.
  }
  listeners.forEach((listener) => listener());
}

export function logAudit(event: string) {
  updateVault((vault) => ({
    ...vault,
    audit: [{ at: new Date().toISOString(), event }, ...vault.audit].slice(0, 200),
  }));
}

export function getVault() {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useVault(): Vault {
  const vault = useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_VAULT,
  );
  useEffect(hydrate, []);
  return vault;
}
