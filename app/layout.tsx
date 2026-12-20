import "./globals.css";
import { BOT } from "../lib/config";
export const metadata = { title: BOT.name, description: `${BOT.name} - independent ${BOT.mode === "demo" ? "practice simulator" : "research dashboard"}` };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
