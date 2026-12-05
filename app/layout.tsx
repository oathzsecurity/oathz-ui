import "./globals.css";
import "leaflet/dist/leaflet.css";

export const metadata = {
  title: "TrackBlock | OATHZ",
  description: "Claim your TrackBlock, set protection hours and see your device’s last known location.",
  icons: { icon: "/trackblock-mark.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-AU"><body>{children}</body></html>;
}
