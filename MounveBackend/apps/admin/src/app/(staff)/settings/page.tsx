"use client";

import { useState, type ReactNode } from "react";
import { NewPasswordFields } from "@/components/NewPasswordFields";
import { Field, LoadState, Notice, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { useAction, useLoad } from "@/lib/hooks";
import type { Activity, Data, Settings } from "@/lib/types";

/** Zero is allowed here, unlike a product price. */
function rupeesFrom(text: string, what: string): number {
  const clean = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) throw new Error(`${what} must be an amount in rupees, such as 99.`);
  return Number(clean);
}

function SettingsForm({ label, save, onSaved, children }: { label: string; save: () => Promise<string>; onSaved?: () => void; children: ReactNode }) {
  const toast = useToast();
  const { busy, error, run } = useAction();
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          toast(await save());
          onSaved?.();
        });
      }}
    >
      {children}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}

function StoreSettings({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [standard, setStandard] = useState(String(settings.shippingPrices.STANDARD));
  const [express, setExpress] = useState(String(settings.shippingPrices.EXPRESS));
  const [threshold, setThreshold] = useState(String(settings.freeShippingThreshold));
  const [gst, setGst] = useState(String(Number((settings.taxRate * 100).toFixed(2))));
  return (
    <>
      <section>
        <h2>Delivery charges</h2>
        <SettingsForm
          label="Save delivery charges"
          onSaved={onSaved}
          save={async () => {
            await api.patch("/admin/settings", {
              shippingPrices: { STANDARD: rupeesFrom(standard, "Standard delivery"), EXPRESS: rupeesFrom(express, "Express delivery") },
              freeShippingThreshold: rupeesFrom(threshold, "The free delivery amount"),
            });
            return "Delivery charges saved. They apply to new orders now.";
          }}
        >
          <div className="field-row">
            <Field label="Standard, in rupees">{(id) => <input id={id} inputMode="decimal" required value={standard} onChange={(e) => setStandard(e.target.value)} />}</Field>
            <Field label="Express, in rupees">{(id) => <input id={id} inputMode="decimal" required value={express} onChange={(e) => setExpress(e.target.value)} />}</Field>
          </div>
          <Field label="Free delivery from, in rupees" hint="Applies to both standard and express.">
            {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" required value={threshold} onChange={(e) => setThreshold(e.target.value)} />}
          </Field>
        </SettingsForm>
      </section>
      <section>
        <h2>GST</h2>
        <SettingsForm
          label="Save GST rate"
          onSaved={onSaved}
          save={async () => {
            const percent = Number(gst);
            if (!gst.trim() || !(percent >= 0 && percent <= 50)) throw new Error("Enter the rate as a percentage, such as 5.");
            await api.patch("/admin/settings", { taxRate: Number((percent / 100).toFixed(4)) });
            return "GST rate saved. It applies to new orders now.";
          }}
        >
          <Field label="GST rate, in percent" hint="Prices already include GST, so this changes the GST shown on orders, not what customers pay. Check it with your accountant.">
            {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" required value={gst} onChange={(e) => setGst(e.target.value)} />}
          </Field>
        </SettingsForm>
      </section>
    </>
  );
}

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  return (
    <SettingsForm
      label="Change password"
      save={async () => {
        if (password !== repeat) throw new Error("The two new passwords don't match.");
        await api.post("/auth/change-password", { currentPassword: current, newPassword: password });
        setCurrent("");
        setPassword("");
        setRepeat("");
        return "Password changed. Your other devices have been signed out.";
      }}
    >
      <Field label="Current password">
        {(id) => <input id={id} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />}
      </Field>
      <NewPasswordFields password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} />
    </SettingsForm>
  );
}

const sentence = (action: string) => {
  if (action === "LOGIN") return "Signed in";
  const words = action.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export default function SettingsPage() {
  const settings = useLoad<Data<Settings>>("/admin/settings");
  const activity = useLoad<Data<Activity[]>>("/admin/audit-logs?limit=30");
  return (
    <>
      <h1>Settings</h1>
      <LoadState error={settings.error} reload={settings.reload} waiting={!settings.body} />
      {settings.body && <StoreSettings settings={settings.body.data} onSaved={activity.reload} />}
      <section>
        <h2>Your password</h2>
        <ChangePassword />
      </section>
      <section>
        <h2>Recent staff activity</h2>
        <LoadState error={activity.error} reload={activity.reload} waiting={!activity.body} />
        {activity.body && (
          <div className="table-wrap">
            <table>
              <tbody>
                {activity.body.data.map((entry) => (
                  <tr key={entry.id}>
                    <td>{sentence(entry.action)}</td>
                    <td>{entry.user?.name ?? "Removed account"}</td>
                    <td className="muted">{dateTime(entry.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
