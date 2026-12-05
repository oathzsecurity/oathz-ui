"use client";

import { useEffect, useRef } from "react";
import type { Fix } from "@/lib/owner";

type Leaflet = typeof import("leaflet");
type MapData = { map: import("leaflet").Map; layers: import("leaflet").LayerGroup; L: Leaflet };
const melbourne: [number, number] = [-37.8175, 144.962];

export default function OwnerMap({ name, fixes }: { name: string; fixes: Fix[] }) {
  const host = useRef<HTMLDivElement>(null);
  const activeMap = useRef<MapData | null>(null);
  const update = useRef<() => void>(() => {});
  const centered = useRef(false);

  update.current = () => {
    if (!activeMap.current) return;
    const { map, layers, L } = activeMap.current;
    layers.clearLayers();
    const latest = fixes.at(-1);
    if (!latest) return;
    const points: [number, number][] = fixes.map(point => [point.latitude, point.longitude]);
    const location: [number, number] = [latest.latitude, latest.longitude];
    if (points.length > 1) {
      L.polyline(points, { color: "#647a2d", opacity: 0.9, weight: 3, dashArray: "5 7" }).addTo(layers);
      points.slice(0, -1).forEach(point => L.circleMarker(point, { radius: 4, color: "#fff", fillColor: "#6f843a", fillOpacity: 1, weight: 2 }).addTo(layers));
    }
    if (latest.accuracy_m) {
      L.circle(location, { radius: latest.accuracy_m, color: "#678139", fillColor: "#a6bc75", weight: 1, fillOpacity: 0.18 }).addTo(layers);
    }
    const title = document.createElement("span");
    title.innerText = name;
    L.marker(location, {
      icon: L.divIcon({
        className: "tb-map-pin", html: '<div class="pin-mark"><i></i></div>',
        iconSize: [36, 36], iconAnchor: [18, 18],
      }),
    }).bindTooltip(title, { permanent: true, direction: "right", offset: [18, 0], className: "tb-map-label" }).addTo(layers);
    if (!centered.current) {
      if (points.length === 1) map.setView(location, 16);
      else map.fitBounds(L.latLngBounds(points), { padding: [65, 65], maxZoom: 15 });
      centered.current = true;
    }
  };

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    import("leaflet").then((L) => {
      if (cancelled || !host.current) return;
      const map = L.map(host.current, { zoomControl: false, scrollWheelZoom: false }).setView(melbourne, 13);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      L.control.scale({ position: "bottomleft", imperial: false }).addTo(map);
      L.tileLayer(process.env.NEXT_PUBLIC_TRACKBLOCK_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      activeMap.current = { map, layers: L.layerGroup().addTo(map), L };
      update.current();
      observer = new ResizeObserver(() => map.invalidateSize());
      observer.observe(host.current);
    }).catch(() => { if (host.current) host.current.textContent = "Map unavailable. Location details are shown below."; });
    return () => {
      cancelled = true;
      observer?.disconnect();
      activeMap.current?.map.remove();
      activeMap.current = null;
      centered.current = false;
    };
  }, []);

  useEffect(() => { update.current(); }, [fixes, name]);

  return <div ref={host} className="owner-map" aria-label="TrackBlock location map" />;
}
