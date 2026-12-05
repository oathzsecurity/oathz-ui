export type Mode = "armed" | "heartbeat" | "chase";
export type Schedule = { enabled: boolean; days: number[]; start: string; end: string; timezone: string };
export type Fix = { latitude: number; longitude: number; fixed_at: string; accuracy_m: number | null };
export type Device = {
  serial: string; name: string; schedule: Schedule; chase: boolean;
  manual_mode?: "armed" | "heartbeat" | null;
  chase_origin?: "manual" | "movement" | null; chase_started_at?: string | null;
  revision: number; applied_revision: number | null; reported_mode: Mode | null;
  last_seen: string | null; fixes: Fix[];
};

export const defaultSchedule: Schedule = {
  enabled: false, days: [1, 2, 3, 4, 5], start: "07:00", end: "16:00", timezone: "Australia/Melbourne",
};

const origin = process.env.NEXT_PUBLIC_TRACKBLOCK_API || "https://api.oathzsecurity.com";

export async function ownerApi<T>(path: string, token: string, payload?: unknown, method?: string): Promise<T> {
  let response;
  try {
    response = await fetch(origin + "/v1/owner" + path, {
      method: method || (payload ? "POST" : "GET"),
      headers: { Authorization: "Bearer " + token, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("TrackBlock service could not be reached. Please try again.");
  }
  if (response.status === 404 && !(response.headers.get("content-type") || "").includes("application/json")) {
    throw new Error("The owner API is awaiting deployment. You can explore the dashboard in the sample workspace.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || "TrackBlock service is temporarily unavailable.");
  return result;
}

export function createSample(): Device {
  const now = Date.now();
  const fixes = [
    [-37.82028, 144.9545],
    [-37.8194, 144.9574],
    [-37.8178, 144.9592],
    [-37.81628, 144.9631],
  ].map(([latitude, longitude], i, points) => ({
    latitude, longitude, fixed_at: new Date(now - (points.length-i)*110000).toISOString(), accuracy_m: 16,
  }));
  return {
    serial: "TB-SAMPLE-01", name: "TrackBlock 01", schedule: { ...defaultSchedule, enabled: true },
    last_seen: new Date(now - 22000).toISOString(), reported_mode: "armed", applied_revision: 1,
    revision: 1, chase: false, fixes,
  };
}

export function timeAgo(value: string | null) {
  if (!value) return "Waiting for update";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + " min ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " hr ago";
  return Math.floor(seconds / 86400) + " d ago";
}
