"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import {
  Activity, Box, CalendarClock, Check, ChevronDown, Clock3, Crosshair, Download, Fingerprint,
  LayoutGrid, MapPin, Menu, Plus, Radio, Shield, ShieldCheck, Signal, X,
} from "lucide-react";
import { auth } from "@/firebase/clientApp";
import { createSample, defaultSchedule, ownerApi, timeAgo, type Device, type Schedule } from "@/lib/owner";
import OwnerMap from "./OwnerMap";

type DialogKind = "auth" | "claim" | "practice" | "schedule" | "chase";
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const modeNames = { armed: "Armed", heartbeat: "Heartbeat", chase: "Chase" };

function Dialog({ title, text, onClose, children }: { title: string; text?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="dialog" onCancel={onClose}>
    <div className="dialog-title"><h2>{title}</h2><button className="icon-button" type="button" aria-label="Close" onClick={onClose}><X size={20} /></button></div>
    {text && <p className="dialog-description">{text}</p>}
    {children}
  </dialog>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function positionText(device: Device) {
  const fix = device.fixes.at(-1);
  return fix ? [fix.latitude, fix.longitude].map(value => value.toFixed(5)).join(", ") : "Awaiting GPS fix";
}

function isPending(device: Device) {
  return device.revision > 0 && device.applied_revision !== device.revision;
}

function ScheduleForm({ existing, onSave, busy }: { existing: Schedule; onSave: (schedule: Schedule) => void; busy: boolean }) {
  const [draft, setDraft] = useState(existing);
  const [notice, setNotice] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft.enabled && (!draft.days.length || draft.start === draft.end)) {
      setNotice("Choose at least one day and two different times.");
      return;
    }
    onSave(draft);
  }
  return <form className="form" onSubmit={submit}>
    <label className="toggle-row"><span><strong>Scheduled heartbeat</strong><small>Pause movement alerts during these hours.</small></span>
      <input type="checkbox" className="switch" checked={draft.enabled} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /></label>
    <fieldset disabled={!draft.enabled}>
      <legend>Repeat on</legend>
      <div className="day-picker">{weekdays.map((label, i) => {
        const day = (i + 1) % 7;
        const pressed = draft.days.includes(day);
        return <button key={day} type="button" aria-pressed={pressed} className={pressed ? "active" : ""}
          onClick={() => setDraft({ ...draft, days: pressed ? draft.days.filter(value => value !== day) : [...draft.days, day] })}>{label}</button>;
      })}</div>
      <div className="fields-pair">
        <Field label="Heartbeat starts"><input type="time" required value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></Field>
        <Field label="Re-arm at"><input type="time" required value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></Field>
      </div>
      <Field label="Time zone"><select value={draft.timezone} onChange={e => setDraft({ ...draft, timezone: e.target.value })}>
        {[...new Set([draft.timezone, "Australia/Melbourne", "Australia/Brisbane", "Australia/Adelaide", "Australia/Perth", "Pacific/Auckland", "UTC", Intl.DateTimeFormat().resolvedOptions().timeZone])].map(zone => <option key={zone}>{zone}</option>)}
      </select></Field>
      {draft.end < draft.start && <small className="muted">The window ends the following day.</small>}
    </fieldset>
    {notice && <p className="error" role="alert">{notice}</p>}
    <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save schedule"}</button>
  </form>;
}

export default function OwnerDashboard({ startAtSignIn = false }: { startAtSignIn?: boolean }) {
  const [account, setAccount] = useState<User | null>(null);
  const [accountReady, setAccountReady] = useState(false);
  const [sample, setSample] = useState<Device | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState("");
  const [dialog, setDialog] = useState<DialogKind | null>(startAtSignIn ? "auth" : null);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [toast, setToast] = useState("");
  const [sampleWorkspace, setSampleWorkspace] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [, refreshClock] = useState(0);
  const activity = useRef<HTMLElement>(null);
  const demo = !account || sampleWorkspace;
  const device = demo ? sample : devices.find(item => item.serial === selected) || devices[0];
  const fix = device?.fixes.at(-1);
  const pending = device ? isPending(device) : false;

  useEffect(() => {
    try {
      const stored = localStorage.getItem("trackblock.sample");
      setSample(stored ? JSON.parse(stored) : createSample());
    } catch { setSample(createSample()); }
    return onAuthStateChanged(auth, user => {
      setAccount(user);
      setAccountReady(true);
      setSampleWorkspace(!user);
      if (!user) { setDevices([]); setSelected(""); }
    });
  }, []);

  const refreshDevices = useCallback(async (user: User, signal?: AbortSignal) => {
    try {
      const result = await ownerApi<{ devices: Device[] }>("/devices", await user.getIdToken());
      if (!signal?.aborted) { setDevices(result.devices); setConnectionError(""); }
    } catch (err) {
      if (!signal?.aborted) setConnectionError(err instanceof Error ? err.message : "Connection unavailable.");
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => refreshClock(value => value + 1), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!account) return;
    const controller = new AbortController();
    function refresh() { if (account && document.visibilityState === "visible") void refreshDevices(account, controller.signal); }
    refresh();
    const timer = setInterval(refresh, 4000);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [account, refreshDevices]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  function open(kind: DialogKind | null) { setError(""); setDialog(kind); setNavOpen(false); }
  function updateSample(value: Device) {
    setSample(value);
    localStorage.setItem("trackblock.sample", JSON.stringify(value));
  }
  function claim() {
    if (!account) { setSignup(true); open("auth"); }
    else { setSampleWorkspace(false); open("claim"); }
  }
  async function handle(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await task(); }
    catch (err) {
      const message = err instanceof Error ? err.message : "Please try again.";
      const authErrors: Record<string, string> = {
        "auth/invalid-credential": "Email or password is incorrect.",
        "auth/email-already-in-use": "That email already has an account. Choose Sign in.",
        "auth/operation-not-allowed": "Email sign-in is currently unavailable.",
        "auth/weak-password": "Choose a stronger password.",
        "auth/too-many-requests": "Too many attempts. Please try again later.",
      };
      const code = typeof err === "object" && err && "code" in err ? String(err.code) : "";
      setError(code.startsWith("auth/") ? authErrors[code] || "Unable to sign in. Please try again." : message);
    } finally { setBusy(false); }
  }

  function submitAuth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void handle(async () => {
      const credentials = [auth, String(form.get("email")).trim(), String(form.get("password"))] as const;
      const result = signup ? await createUserWithEmailAndPassword(...credentials) : await signInWithEmailAndPassword(...credentials);
      setAccount(result.user);
      setSampleWorkspace(false);
      open(signup ? "claim" : null);
      setToast(signup ? "Account created" : "Signed in");
    });
  }

  function submitClaim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payload = { serial: String(form.get("serial")).trim().toUpperCase(), code: String(form.get("code")).trim(), name: String(form.get("name")).trim() };
    void handle(async () => {
      if (dialog === "practice") {
        if (payload.serial !== "TB-SAMPLE-01" || payload.code.toUpperCase() !== "SAMPLE-01") throw new Error("Use the sample serial and code shown above.");
        updateSample({ ...createSample(), name: payload.name, schedule: defaultSchedule });
        setSampleWorkspace(true);
        open("schedule");
        setToast("Sample TrackBlock claimed");
        return;
      }
      if (!account) return;
      const result = await ownerApi<{ device: Device }>("/claim", await account.getIdToken(), payload);
      setDevices(current => [result.device, ...current.filter(item => item.serial !== result.device.serial)]);
      setSelected(result.device.serial);
      open("schedule");
      setToast("TrackBlock claimed");
    });
  }

  function saveSchedule(schedule: Schedule) {
    if (!device) return;
    void handle(async () => {
      if (demo) updateSample({ ...device, schedule });
      else if (account) {
        await ownerApi("/devices/" + encodeURIComponent(device.serial) + "/schedule", await account.getIdToken(), schedule, "PUT");
        await refreshDevices(account);
      }
      open(null);
      setToast(demo ? "Sample schedule saved" : "Schedule saved. It will sync on the next check-in.");
    });
  }

  function changeProtection(mode: "armed" | "disarmed" | "schedule") {
    if (!device) return;
    void handle(async () => {
      if (demo) {
        const nextMode = mode === "disarmed" ? "heartbeat" : "armed";
        updateSample({
          ...device, manual_mode: mode === "schedule" ? null : nextMode, reported_mode: nextMode,
          chase: false, chase_origin: null, chase_started_at: null,
        });
      } else if (account) {
        await ownerApi("/devices/" + encodeURIComponent(device.serial) + "/protection", await account.getIdToken(), { mode }, "PUT");
        await refreshDevices(account);
      }
      setToast(demo ? "Sample protection updated" : "Protection request sent");
    });
  }

  function toggleChase() {
    if (!device) return;
    void handle(async () => {
      if (demo) updateSample({
        ...device, chase: !device.chase, reported_mode: device.chase ? (device.manual_mode ?? "armed") : "chase",
        chase_origin: device.chase ? null : "manual", chase_started_at: device.chase ? null : new Date().toISOString(),
      });
      else if (account) {
        await ownerApi("/devices/" + encodeURIComponent(device.serial) + "/chase", await account.getIdToken(), { enabled: !device.chase }, "PUT");
        await refreshDevices(account);
      }
      open(null);
      setToast(demo ? (device.chase ? "Sample chase ended" : "Sample chase started") : "Request saved for the next check-in");
    });
  }

  function exportHistory() {
    if (!device?.fixes.length) return;
    const rows = device.fixes.map(row => [row.fixed_at, row.latitude, row.longitude, row.accuracy_m ?? ""].join(","));
    const url = URL.createObjectURL(new Blob([["fixed_at_utc,latitude,longitude,accuracy_m", ...rows].join("\n") + "\n"], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = device.serial + "-location-history.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const schedule = device?.schedule;
  const mode = device?.reported_mode;
  const protectionLabel = mode === "heartbeat" && device?.manual_mode === "heartbeat" ? "Disarmed" : mode ? modeNames[mode] : "Awaiting device";
  const pendingLabel = device?.chase ? "Starting Chase Mode…" : device?.manual_mode === "armed" ? "Arming · waiting for device" :
    device?.manual_mode === "heartbeat" ? "Disarming · waiting for device" : "Waiting for device confirmation";
  const title = device?.name || "Your TrackBlocks";
  const dateLabel = fix ? new Intl.DateTimeFormat("en-AU", { timeStyle: "short", dateStyle: "medium", timeZone: schedule?.timezone }).format(new Date(fix.fixed_at)) : "Awaiting GPS fix";

  return <div className="workspace">
    <aside className={"sidebar" + (navOpen ? " expanded" : "")}>
      <a className="brand" href="/" aria-label="TrackBlock dashboard"><img src="/trackblock-mark.svg" alt="" /><span>TrackBlock<small>OATHZ SECURITY</small></span></a>
      <div className="nav-group"><span className="nav-label">Workspace</span>
        <button className="nav-item current" onClick={() => { window.scrollTo({ top: 0, behavior: "smooth" }); setNavOpen(false); }}><LayoutGrid size={19} /> Overview</button>
        <button className="nav-item" onClick={() => device ? open("schedule") : claim()}><Shield size={19} /> Protection</button>
        <button className="nav-item" onClick={() => { activity.current?.scrollIntoView({ behavior: "smooth" }); setNavOpen(false); }}><Activity size={19} /> Activity</button>
      </div>
      <div className="sidebar-bottom">
        <div className="workspace-switch"><div className="workspace-icon"><Box size={17} /></div><div><strong>{demo ? "Sample workspace" : "Owner workspace"}</strong><small>{demo ? "Explore TrackBlock" : account?.email}</small></div></div>
        {account && <><button className="nav-item" onClick={() => { setSampleWorkspace(!sampleWorkspace); setNavOpen(false); }}>{demo ? "My TrackBlocks" : "View sample workspace"}</button>
          <button className="nav-item" onClick={() => { void signOut(auth).catch(() => setToast("Could not sign out. Please try again.")); }}>Sign out</button></>}
      </div>
    </aside>
    <main className="main">
      <header className="topbar">
        <button className="icon-button mobile-nav" aria-label="Menu" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)}><Menu size={22} /></button>
        <span className="top-path">Owner dashboard</span>
        <div className="top-actions">
          {!account && accountReady && <button className="button ghost sign-in" onClick={() => { setSignup(false); open("auth"); }}>Sign in</button>}
          <button className="button primary" onClick={claim}><Plus size={17} /> Claim a TrackBlock</button>
        </div>
      </header>
      <div className="content">
        <div className="overview-intro">
          <div><div className="overline"><span /> {demo ? "SAMPLE WORKSPACE" : "MY DEVICES"}</div>
            <h1>{title}</h1><p>{demo ? "Explore protection, location and activity with sample data." : "Manage protection and see where your TrackBlock last checked in."}</p></div>
          {demo ? <button className="button secondary" onClick={() => open("practice")}><Fingerprint size={17} /> Try setup</button> : devices.length > 1 && <label className="device-select"><span className="sr-only">Select device</span>
            <select value={device?.serial} onChange={e => setSelected(e.target.value)}>{devices.map(item => <option key={item.serial} value={item.serial}>{item.name}</option>)}</select><ChevronDown size={16} /></label>}
        </div>
        {!demo && connectionError && <div role="status" className="connection-banner"><Radio size={20} /><div>{connectionError}</div><button className="button secondary" onClick={() => account && void refreshDevices(account)}>Retry</button></div>}
        {device ? <>
          <div className="summary-band">
            <div className="summary"><div className="summary-icon"><ShieldCheck size={20} /></div><div><span>Protection</span><strong>{protectionLabel}</strong>{pending && <small>Update pending</small>}</div></div>
            <div className="summary"><div className="summary-icon"><Signal size={20} /></div><div><span>Last check-in</span><strong>{timeAgo(device.last_seen)}</strong></div></div>
            <div className="summary"><div className="summary-icon"><MapPin size={20} /></div><div><span>Last GPS fix</span><strong>{timeAgo(fix?.fixed_at ?? null)}</strong></div></div>
          </div>
          <section className="panel protection-controls" aria-labelledby="protection-control-heading">
            <div className="feature-icon"><ShieldCheck size={20} /></div>
            <div className="protection-detail">
              <h2 id="protection-control-heading">Protection control</h2>
              <p role="status">{pending ? pendingLabel : device.manual_mode ? "Manual override · " + protectionLabel : "Following your protection schedule"}</p>
            </div>
            <div className="protection-actions">
              {device.manual_mode && <button className="button ghost" disabled={busy} onClick={() => changeProtection("schedule")}>Use schedule</button>}
              <div className="protection-toggle" aria-label="Manual protection mode">
                <button className="button" type="button" aria-pressed={device.manual_mode === "heartbeat"} disabled={busy} onClick={() => changeProtection("disarmed")}>Disarm</button>
                <button className="button" type="button" aria-pressed={device.manual_mode === "armed"} disabled={busy} onClick={() => changeProtection("armed")}>Arm</button>
              </div>
            </div>
          </section>
          {error && !dialog && <p className="error protection-message" role="alert">{error}</p>}
          {device.chase_origin === "movement" && device.chase_started_at && <div className="movement-banner" role="status">
            <Activity size={19} /><div><strong>Movement detected</strong><span> Chase Mode started {timeAgo(device.chase_started_at).toLowerCase()}.</span></div>
          </div>}
          <div className="monitor-grid">
            <section className="panel map-panel" aria-labelledby="location-heading">
              <div className="panel-heading"><div><h2 id="location-heading">Device location</h2><p>Last known location and recent fixes</p></div>
                <span className="pill"><Crosshair size={14} /> {demo ? "Sample data" : fix ? "GPS" : "Waiting for GPS"}</span></div>
              <div className="map-wrap"><OwnerMap key={device.serial + demo} name={device.name} fixes={device.fixes} />
                {!fix && <div className="map-message"><MapPin size={19} /> Waiting for the first location</div>}</div>
              <div className="map-footer"><span><MapPin size={15} /> {positionText(device)}</span><time dateTime={fix?.fixed_at}>{dateLabel}</time></div>
            </section>
            <div className="monitor-side">
              <section className="panel side-panel">
                <div className="feature-icon"><CalendarClock size={20} /></div>
                <h2>Protection schedule</h2>
                <p>{schedule?.enabled ? "Heartbeat hours" : "Armed outside heartbeat hours."}</p>
                {schedule?.enabled && <div className="schedule-details"><strong>{schedule.start} – {schedule.end}</strong>
                  <span>{weekdays.filter((_, i) => schedule.days.includes((i + 1) % 7)).join(" · ")}</span>
                  <span>{schedule.timezone.replaceAll("_", " ")}</span></div>}
                <button className="button secondary wide" onClick={() => open("schedule")}>{schedule?.enabled ? "Edit schedule" : "Set schedule"}</button>
              </section>
              <section className="panel side-panel recovery">
                <div className="feature-icon"><Crosshair size={20} /></div>
                <h2>Chase mode</h2><p>{device.chase ? (pending ? "Waiting for the device to apply the request." : mode === "chase" ? "Chase Mode is active." : "Chase Mode requested.") : "Request more frequent fixes if this TrackBlock goes missing."}</p>
                <button className="button secondary wide" onClick={() => open("chase")}>{device.chase ? "End chase mode" : "Start chase mode"}</button>
              </section>
            </div>
          </div>
          <section ref={activity} className="panel activity-panel" aria-labelledby="activity-heading">
            <div className="panel-heading"><div><h2 id="activity-heading">Recent location fixes</h2><p>{device.serial}</p></div>
              <button className="button secondary" disabled={!device.fixes.length} onClick={exportHistory}><Download size={16} /> Export CSV</button></div>
            {device.fixes.length ? <ul className="activity-list">{device.fixes.slice(-5).reverse().map(row => <li key={row.fixed_at}>
              <div className="activity-icon"><MapPin size={17} /></div><div><strong>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</strong>
                <span>{row.accuracy_m ? "Accuracy ±" + row.accuracy_m + " m" : "GPS fix"}</span></div>
              <time dateTime={row.fixed_at}><Clock3 size={15} /> {timeAgo(row.fixed_at)}</time></li>)}</ul> : <p className="activity-empty">Location fixes will appear after your device sends GPS data.</p>}
          </section>
        </> : !demo ? <section ref={activity} className="panel empty-state"><div className="feature-icon"><Box size={27} /></div>
          <h2>Claim your first TrackBlock</h2><p>Have the serial number and private claim code handy.</p>
          <button className="button primary" onClick={claim}><Plus size={17} /> Claim device</button>
          <button className="button ghost" onClick={() => setSampleWorkspace(true)}>Explore sample workspace</button></section> : <div className="panel activity-empty" role="status">Loading dashboard…</div>}
      </div>
      <footer className="footer">TrackBlock <span>by OATHZ</span></footer>
    </main>

    {dialog && <Dialog key={dialog} title={dialog === "auth" ? (signup ? "Create your account" : "Sign in") : dialog === "practice" ? "Practice claiming a device" :
      dialog === "claim" ? "Claim a TrackBlock" : dialog === "schedule" ? "Protection schedule" : device?.chase ? "End chase mode?" : "Start chase mode?"}
      text={dialog === "claim" ? "Enter the serial number and private claim code supplied with your device." :
        dialog === "practice" ? "This sample setup is saved in this browser." :
        dialog === "chase" ? (demo ? "Try chase mode with sample data." : "Your device will receive this request on its next check-in.") : undefined}
      onClose={() => open(null)}>
      {dialog === "auth" && <form className="form" onSubmit={submitAuth}>
        <Field label="Email"><input name="email" type="email" autoComplete="email" required autoFocus /></Field>
        <Field label="Password"><input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} required /></Field>
        <button className="button primary" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
        <button type="button" className="button ghost" onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "I have an account" : "Create an account"}</button>
      </form>}
      {(dialog === "claim" || dialog === "practice") && <form className="form" onSubmit={submitClaim}>
        <Field label="Serial number"><input name="serial" required maxLength={48} autoFocus autoCapitalize="characters" defaultValue={dialog === "practice" ? "TB-SAMPLE-01" : ""} /></Field>
        <Field label="Claim code"><input name="code" required maxLength={128} autoComplete="off" spellCheck={false} defaultValue={dialog === "practice" ? "SAMPLE-01" : ""} /></Field>
        <Field label="Device name"><input name="name" defaultValue="TrackBlock 01" maxLength={48} required /></Field>
        <button className="button primary" disabled={busy}>{busy ? "Claiming…" : dialog === "practice" ? "Claim sample device" : "Claim device"}</button>
      </form>}
      {dialog === "schedule" && <ScheduleForm existing={device?.schedule ?? defaultSchedule} busy={busy} onSave={saveSchedule} />}
      {dialog === "chase" && <button className="button primary wide" disabled={busy} onClick={toggleChase}>{busy ? "Saving…" : device?.chase ? "End chase mode" : "Start chase mode"}</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>}
    {toast && <div className="toast" role="status"><Check size={17} />{toast}</div>}
  </div>;
}
