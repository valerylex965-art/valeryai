import { Bluetooth, Car, Download, FolderOpen, KeyRound, Landmark, MapPin, Smartphone, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BRIDGE_FILES } from "@/lib/apex-bridges";
import {
  logAudit,
  SMARTCAR_AUTHORIZE_URL,
  updateVault,
  type StoragePath,
  type Vault,
  type VehicleLink,
  type VehicleProvider,
} from "@/lib/apex-store";
import type { Brand, ConsentId, Persona } from "@/lib/brain-schema";

import { canChooseSaveFolder, chooseSaveFolder, downloadBlob } from "./AutoStorageAndMediaFactory";

const BRANDS: { id: Brand; name: string; example: string }[] = [
  { id: "bmw", name: "BMW", example: "“Start my BMW”" },
  { id: "mercedes", name: "Mercedes-Benz", example: "“Unlock Benz”" },
  { id: "vw", name: "Volkswagen", example: "“Check VW GPS”" },
];

const PROVIDERS: { id: VehicleProvider; name: string; authorizeUrl: string }[] = [
  { id: "smartcar", name: "Smartcar", authorizeUrl: SMARTCAR_AUTHORIZE_URL },
  { id: "highmobility", name: "High Mobility", authorizeUrl: "https://owner-panel.high-mobility.com/oauth/new" },
  { id: "homeassistant", name: "Home Assistant / ESP32 relay", authorizeUrl: "" },
];

const CONSENTS: { id: ConsentId; name: string; about: string }[] = [
  { id: "stitch", name: "Stitch", about: "Open finance account data" },
  { id: "ozow", name: "Ozow", about: "Instant EFT payments" },
  { id: "bank", name: "Bank sandbox", about: "Your bank's test environment" },
  { id: "cipc", name: "CIPC / Gov", about: "Accredited company and government records" },
];

const KEYS: { id: keyof Vault["keys"]; name: string; note: string }[] = [
  { id: "elevenlabs", name: "ElevenLabs", note: "Used now: gives Lex and Valery studio voices." },
  { id: "lelapa", name: "Lelapa AI (Vulavula)", note: "Saved on this device, ready for African-language voice." },
  { id: "openrouter", name: "OpenRouter", note: "Saved on this device, ready for extra reasoning." },
  { id: "fal", name: "Fal.ai", note: "Saved on this device, ready for media generation." },
];

const STORAGE_PATHS: StoragePath[] = ["Downloads", "SD Card", "Documents"];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="glass space-y-3 rounded-xl p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/* ---------------- Tab 1: vehicles ---------------- */

function VehiclesTab({ vault }: { vault: Vault }) {
  const set = (brand: Brand, change: Partial<VehicleLink>) =>
    updateVault((v) => ({ ...v, vehicles: { ...v.vehicles, [brand]: { ...v.vehicles[brand], ...change } } }));

  const authorise = (brand: Brand) => {
    const link = vault.vehicles[brand];
    const url = new URL(link.authorizeUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", link.clientId);
    url.searchParams.set("scope", link.scope);
    url.searchParams.set("redirect_uri", window.location.origin);
    window.open(url.toString(), "_blank", "noopener");
    logAudit(`Opened ${brand.toUpperCase()} authorisation with ${link.provider}`);
  };

  const test = async (brand: Brand, name: string) => {
    const link = vault.vehicles[brand];
    try {
      const response = await fetch(link.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(link.token ? { Authorization: `Bearer ${link.token}` } : {}) },
        body: JSON.stringify({ command: "ping", brand, provider: link.provider }),
      });
      if (!response.ok) throw new Error(String(response.status));
      toast.success(`${name} bridge answered.`);
    } catch {
      toast.error(`${name} bridge did not answer. Check the address and token.`);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Voice commands are sent to the bridge address you save here. A vehicle counts as linked once it has one.
      </p>
      {BRANDS.map(({ id, name, example }) => {
        const link = vault.vehicles[id];
        const needsOAuth = link.provider !== "homeassistant";
        return (
          <Panel
            key={id}
            title={name}
            aside={
              <span className={`text-[11px] ${link.webhookUrl ? "text-persona" : "text-muted-foreground"}`}>
                {link.webhookUrl ? "Linked" : `Not linked · ${example}`}
              </span>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Connection">
                <select
                  className={selectClass}
                  value={link.provider}
                  onChange={(event) => {
                    const provider = PROVIDERS.find((p) => p.id === event.target.value) ?? PROVIDERS[0];
                    if (provider) set(id, { provider: provider.id, authorizeUrl: provider.authorizeUrl });
                  }}
                >
                  {PROVIDERS.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Bridge / webhook address">
                <Input
                  type="url"
                  placeholder="https://…/command"
                  value={link.webhookUrl}
                  onChange={(event) => set(id, { webhookUrl: event.target.value.trim() })}
                />
              </Field>
              {needsOAuth && (
                <>
                  <Field label="OAuth2 client ID">
                    <Input value={link.clientId} onChange={(event) => set(id, { clientId: event.target.value.trim() })} />
                  </Field>
                  <Field label="Permissions (scope)">
                    <Input value={link.scope} onChange={(event) => set(id, { scope: event.target.value })} />
                  </Field>
                </>
              )}
              <Field label="Access token">
                <Input
                  type="password"
                  autoComplete="off"
                  value={link.token}
                  onChange={(event) => set(id, { token: event.target.value.trim() })}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              {needsOAuth && (
                <Button size="sm" variant="secondary" disabled={!link.clientId} onClick={() => authorise(id)}>
                  Authorise with {PROVIDERS.find((p) => p.id === link.provider)?.name}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={!link.webhookUrl} onClick={() => void test(id, name)}>
                Send test
              </Button>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

/* ---------------- Tab 2: open finance & gov ---------------- */

function FinanceTab({ vault }: { vault: Vault }) {
  const set = (id: ConsentId, change: Partial<Vault["consents"][ConsentId]>) =>
    updateVault((v) => ({ ...v, consents: { ...v.consents, [id]: { ...v.consents[id], ...change } } }));

  const toggle = (id: ConsentId, name: string) => {
    const link = vault.consents[id];
    if (link.granted) {
      set(id, { granted: false, grantedAt: "" });
      logAudit(`Consent withdrawn: ${name}`);
      toast.success(`${name} consent withdrawn.`);
    } else {
      set(id, { granted: true, grantedAt: new Date().toISOString() });
      logAudit(`Consent granted: ${name} (${link.scopes || "no scopes"}) via ${link.middlewareUrl}`);
      toast.success(`${name} consent recorded.`);
    }
  };

  const check = async (id: ConsentId, name: string) => {
    try {
      const response = await fetch(vault.consents[id].middlewareUrl, { method: "GET" });
      if (!response.ok) throw new Error(String(response.status));
      logAudit(`Middleware reachable: ${name}`);
      toast.success(`${name} middleware answered.`);
    } catch {
      logAudit(`Middleware unreachable: ${name}`);
      toast.error(`${name} middleware did not answer.`);
    }
  };

  const exportLog = () => {
    const csv = ["When,Event", ...vault.audit.map((e) => `${e.at},"${e.event.replace(/"/g, '""')}"`)].join("\n");
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "popia-audit-log.csv");
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Nothing is read without your explicit consent. Requests go only to your own authorised Spring Boot middleware,
        and every grant, withdrawal and check is written to the POPIA audit log below.
      </p>
      {CONSENTS.map(({ id, name, about }) => {
        const link = vault.consents[id];
        return (
          <Panel
            key={id}
            title={name}
            aside={
              <span className={`text-[11px] ${link.granted ? "text-persona" : "text-muted-foreground"}`}>
                {link.granted ? `Consent given ${new Date(link.grantedAt).toLocaleDateString()}` : about}
              </span>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Middleware address (OAuth 2.1)">
                <Input
                  type="url"
                  placeholder="https://your-middleware…"
                  value={link.middlewareUrl}
                  disabled={link.granted}
                  onChange={(event) => set(id, { middlewareUrl: event.target.value.trim() })}
                />
              </Field>
              <Field label="What it may access (scopes)">
                <Input value={link.scopes} disabled={link.granted} onChange={(event) => set(id, { scopes: event.target.value })} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={link.granted ? "outline" : "default"}
                disabled={!link.granted && !link.middlewareUrl}
                onClick={() => toggle(id, name)}
              >
                {link.granted ? "Withdraw consent" : "Give explicit consent"}
              </Button>
              <Button size="sm" variant="outline" disabled={!link.middlewareUrl} onClick={() => void check(id, name)}>
                Check middleware
              </Button>
            </div>
          </Panel>
        );
      })}

      <Panel
        title="POPIA audit log"
        aside={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!vault.audit.length} onClick={exportLog}>
              <Download className="size-3.5" /> Export
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!vault.audit.length}
              onClick={() => updateVault((v) => ({ ...v, audit: [] }))}
              aria-label="Clear audit log"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        }
      >
        {vault.audit.length ? (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
            {vault.audit.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="flex gap-3">
                <time className="shrink-0 text-muted-foreground">{new Date(entry.at).toLocaleString()}</time>
                <span className="min-w-0 break-words">{entry.event}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No activity recorded yet.</p>
        )}
      </Panel>
    </div>
  );
}

/* ---------------- Tab 3: device, GPS & bridges ---------------- */

interface BluetoothApi {
  requestDevice: (options: { acceptAllDevices: boolean }) => Promise<{ name?: string }>;
}

function DeviceTab({ vault }: { vault: Vault }) {
  const [position, setPosition] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [tracking, setTracking] = useState(false);
  const [bluetoothName, setBluetoothName] = useState("");
  const [folderName, setFolderName] = useState("");
  const watch = useRef<number | null>(null);

  const stopTracking = () => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setTracking(false);
  };
  useEffect(() => stopTracking, []);

  const toggleGps = () => {
    if (tracking) return stopTracking();
    if (!("geolocation" in navigator)) {
      toast.error("This device does not share its location with the browser.");
      return;
    }
    setTracking(true);
    watch.current = navigator.geolocation.watchPosition(
      ({ coords }) => setPosition({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      () => {
        stopTracking();
        toast.error("Location access is blocked. Allow it in your browser.");
      },
      { enableHighAccuracy: true },
    );
  };

  const pairBluetooth = async () => {
    const bluetooth = (navigator as unknown as { bluetooth?: BluetoothApi }).bluetooth;
    if (!bluetooth) {
      toast.error("This browser cannot pair Bluetooth devices. Try Chrome on Android or desktop.");
      return;
    }
    try {
      const device = await bluetooth.requestDevice({ acceptAllDevices: true });
      setBluetoothName(device.name ?? "Unnamed device");
    } catch {
      // The user closed the chooser.
    }
  };

  const pickFolder = async () => {
    try {
      const name = await chooseSaveFolder();
      if (name) {
        setFolderName(name);
        toast.success(`Files will now be written straight into “${name}”.`);
      }
    } catch {
      // The user closed the chooser.
    }
  };

  return (
    <div className="space-y-4">
      <Panel
        title="Live GPS"
        aside={
          <Button size="sm" variant={tracking ? "outline" : "secondary"} onClick={toggleGps}>
            <MapPin className="size-3.5" /> {tracking ? "Stop" : "Start"}
          </Button>
        }
      >
        <p className="text-xs text-muted-foreground">
          {position
            ? `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)} · within ${Math.round(position.accuracy)} m`
            : tracking
              ? "Finding your position…"
              : "Off"}
        </p>
      </Panel>

      <Panel
        title="Bluetooth"
        aside={
          <Button size="sm" variant="secondary" onClick={() => void pairBluetooth()}>
            <Bluetooth className="size-3.5" /> Pair device
          </Button>
        }
      >
        <p className="text-xs text-muted-foreground">{bluetoothName ? `Paired: ${bluetoothName}` : "No device paired"}</p>
      </Panel>

      <Panel title="Where files are saved">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Storage path">
          {STORAGE_PATHS.map((path) => (
            <button
              key={path}
              type="button"
              role="radio"
              aria-checked={vault.storagePath === path}
              onClick={() => updateVault((v) => ({ ...v, storagePath: path }))}
              className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                vault.storagePath === path ? "border-persona bg-persona/15 text-persona" : "border-border hover:bg-accent"
              }`}
            >
              {path}
            </button>
          ))}
        </div>
        {canChooseSaveFolder() && (
          <Button size="sm" variant="outline" onClick={() => void pickFolder()}>
            <FolderOpen className="size-3.5" /> {folderName ? `Folder: ${folderName}` : "Choose an exact folder"}
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          In a browser, files land in the folder the browser downloads to. Choosing an exact folder, such as one on an SD
          card, lasts until you close the app.
        </p>
      </Panel>

      <Panel title="1-click bridge files">
        <div className="grid gap-2 sm:grid-cols-3">
          {BRIDGE_FILES.map((file) => (
            <Button
              key={file.filename}
              size="sm"
              variant="outline"
              className="h-auto flex-col items-start gap-0.5 py-2 text-left"
              onClick={() => {
                downloadBlob(new Blob([file.content], { type: file.mime }), file.filename);
                toast.success("Saved directly to Device Storage / SD Card", { description: file.filename });
              }}
            >
              <span className="flex items-center gap-1.5">
                <Download className="size-3.5" /> {file.label}
              </span>
              <span className="max-w-full truncate text-[10px] text-muted-foreground">{file.filename}</span>
            </Button>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/* ---------------- Tab 4: keys & portraits ---------------- */

async function toPortrait(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  canvas
    .getContext("2d")
    ?.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function KeysTab({ vault }: { vault: Vault }) {
  const upload = async (persona: Persona, file: File | undefined) => {
    if (!file) return;
    try {
      const portrait = await toPortrait(file);
      updateVault((v) => ({ ...v, portraits: { ...v.portraits, [persona]: portrait } }));
      toast.success(`${persona === "valery" ? "Valery" : "Lex"} has a new portrait.`);
    } catch {
      toast.error("That picture could not be read. Try a JPG or PNG.");
    }
  };

  return (
    <div className="space-y-4">
      <Panel title="API keys">
        <p className="text-xs text-muted-foreground">Keys stay in this browser on this device only.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {KEYS.map(({ id, name, note }) => (
            <Field key={id} label={name}>
              <Input
                type="password"
                autoComplete="off"
                placeholder="Paste key"
                value={vault.keys[id]}
                onChange={(event) => updateVault((v) => ({ ...v, keys: { ...v.keys, [id]: event.target.value.trim() } }))}
              />
              <span className="block text-[11px] text-muted-foreground">{note}</span>
            </Field>
          ))}
        </div>
      </Panel>

      <Panel title="Custom portraits">
        <div className="grid gap-3 sm:grid-cols-2">
          {(["valery", "lex"] as const).map((persona) => {
            const name = persona === "valery" ? "Valery" : "Lex";
            const portrait = vault.portraits[persona];
            return (
              <div key={persona} className="flex items-center gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-muted text-xs text-muted-foreground">
                  {portrait ? <img src={portrait} alt={`${name} portrait`} className="size-full object-cover" /> : name[0]}
                </div>
                <div className="min-w-0 space-y-1.5">
                  <p className="text-sm">{name}</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs transition-colors hover:bg-accent">
                      <Upload className="size-3.5" /> Upload photo
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        aria-label={`Upload ${name} portrait`}
                        onChange={(event) => {
                          void upload(persona, event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {portrait && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => updateVault((v) => ({ ...v, portraits: { ...v.portraits, [persona]: "" } }))}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

/* ---------------- The vault ---------------- */

const TABS = [
  { id: "vehicles", label: "Vehicles", icon: Car },
  { id: "finance", label: "Finance & Gov", icon: Landmark },
  { id: "device", label: "Device & Bridges", icon: Smartphone },
  { id: "keys", label: "Keys & Portraits", icon: KeyRound },
] as const;

export function HiddenVaultModal({
  open,
  onOpenChange,
  vault,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vault: Vault;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-h-[90dvh] max-w-3xl overflow-y-auto bg-popover/90 p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-base tracking-[0.25em]">SYSTEM VAULT</DialogTitle>
          <DialogDescription>Everything here is saved on this device as you type.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="vehicles">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
            {TABS.map(({ id, label, icon: Icon }) => (
              <TabsTrigger key={id} value={id} className="gap-1.5 text-xs">
                <Icon className="size-3.5" /> {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="vehicles" className="mt-4">
            <VehiclesTab vault={vault} />
          </TabsContent>
          <TabsContent value="finance" className="mt-4">
            <FinanceTab vault={vault} />
          </TabsContent>
          <TabsContent value="device" className="mt-4">
            <DeviceTab vault={vault} />
          </TabsContent>
          <TabsContent value="keys" className="mt-4">
            <KeysTab vault={vault} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
