// app/devices/page.tsx

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;


import { fetchAPI } from "@/lib/api";
import Link from "next/link";

interface DeviceRow {
  device_id: string;
  last_seen: string | null;
}

export default async function DevicesPage() {
  let devices: DeviceRow[] = [];

  try {
    devices = await fetchAPI("/devices");
  } catch (err) {
    console.error("Error loading devices:", err);
  }

  return (
    <main style={{ padding: "24px" }}>
      <h1 className="text-3xl font-bold mb-6">Devices</h1>

      {devices.length === 0 && (
        <p>No devices found.</p>
      )}

      <ul>
        {devices.map((d) => (
          <li key={d.device_id} className="mb-3">
            <Link
              href={`/devices/${d.device_id}`}
              className="text-blue-600 underline text-lg"
            >
              {d.device_id}
            </Link>
            <div className="text-sm opacity-70">
              Last seen: {d.last_seen || "Never"}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
