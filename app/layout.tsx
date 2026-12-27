import "./base.css";
import "./studio.css";
import "./team.css";
import "./automation.css";
import "./gallery.css";
export const viewport = { themeColor: "#101d38" };

export const metadata = {
  title: "ACES8 Studio",
  applicationName: "ACES8 Studio",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ACES8 Studio", statusBarStyle: "default" },
  icons: {
    icon: "/aces8-studio-favicon.webp",
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
