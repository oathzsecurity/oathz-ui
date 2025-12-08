// app/devices/[id]/page.tsx

import { fetchAPI } from "@/lib/api";
import Link from "next/link";
import DeviceMap from "@/components/DeviceMap";

interface EventRow {
  device_id: string;
  latitude: number | null;
  longitude: number | null;
  timestamp: string;
  chase_session_id: string | null;
}

export default async function DeviceDetail({ params }: { params: { id: string } }) {
  const deviceId = params.id;

  let events: EventRow[] = [];

  try {
    events = await fetchAPI(`/device/${deviceId}/events`);
  } catch (err) {
    console.error("Error loading event history:", err);
  }

  // No events at all?
  if (!events || events.length === 0) {
    return (
      <main style={{ padding: "24px" }}>
        <h1 className="text-3xl font-bold mb-4">{deviceId}</h1>
        <p>No events logged yet.</p>
      </main>
    );
  }

  // Get the last GPS point for the marker
  const latest = [...events].reverse().find((e) => e.latitude && e.longitude);

  const latestLat = latest?.latitude ?? 0;
  const latestLon = latest?.longitude ?? 0;

  // Group events by chase_session_id
  const chaseGroups = new Map<string, EventRow[]>();

  for (const ev of events) {
    if (!ev.chase_session_id) continue;

    if (!chaseGroups.has(ev.chase_session_id)) {
      chaseGroups.set(ev.chase_session_id, []);
    }
    chaseGroups.get(ev.chase_session_id)!.push(ev);
  }

  // Find the most recent chase session
  let latestChase: EventRow[] = [];

  if (chaseGroups.size > 0) {
    const sortedSessions = [...chaseGroups.entries()].sort(
      (a, b) => {
        const aLatest = a[1][a[1].length - 1].timestamp;
        const bLatest = b[1][b[1].length - 1].timestamp;
        return new Date(bLatest).getTime() - new Date(aLatest).getTime();
      }
    );

    latestChase = sortedSessions[0][1];
  }

  // Convert to breadcrumb points
  const points = latestChase
    .filter((e) => e.latitude && e.longitude)
    .map((e) => ({
      latitude: e.latitude!,
      longitude: e.longitude!,
    }));

  return (
    <main style={{ padding: "24px" }}>
      <h1 className="text-3xl font-bold mb-4">{deviceId}</h1>

      <Link href="/devices" className="text-blue-600 underline">
        ← Back to Devices
      </Link>

      <div style={{ marginTop: "24px" }}>
        <DeviceMap
          deviceId={deviceId}
          latitude={latestLat}
          longitude={latestLon}
          points={points}
        />
      </div>

      {points.length === 0 && (
        <p className="mt-4 opacity-70">
          No chase data yet. When a real chase begins, breadcrumb trails will appear here.
        </p>
      )}
    </main>
  );
}
