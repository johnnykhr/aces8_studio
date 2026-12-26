import "./base.css";
import "./studio.css";
import "./team.css";
import "./automation.css";
import "./gallery.css";
export const metadata = {
  title: "ACES8 Studio",
  icons: { icon: "/aces8-studio-favicon.webp" },
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
