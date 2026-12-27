import type { Metadata } from "next";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { ExtensionErrorFilter } from "@/components/common/ExtensionErrorFilter";

export const metadata: Metadata = {
  title: `${process.env.NEXT_PUBLIC_VEHICLE_MODEL || "BMW X5 xDrive45e"} | Vehicle Telemetry & Operations Portal`,
  description:
    "Self-hosted read-only Vehicle Telemetry, Diagnostics, PHEV Energy Analytics & iDrive 7 Companion Portal for BMW G-Series (G05 PHEV).",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ro" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if (typeof window !== 'undefined') {
                window.addEventListener('error', function(e) {
                  if ((e.filename && e.filename.indexOf('chrome-extension://') !== -1) || 
                      (e.error && e.error.stack && e.error.stack.indexOf('chrome-extension://') !== -1) ||
                      (e.message && e.message.indexOf('M_ID') !== -1)) {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    return true;
                  }
                }, true);
                try {
                  var applyTheme = function() {
                    var p = localStorage.getItem('x5live-theme') || 'auto';
                    var sysLight = window.matchMedia('(prefers-color-scheme: light)').matches;
                    var t = (p === 'light' || p === 'dark') ? p : (sysLight ? 'light' : 'dark');
                    document.documentElement.dataset.theme = t;
                  };
                  applyTheme();
                  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);
                  window.addEventListener('storage', applyTheme);
                  window.addEventListener('x5-theme-change', applyTheme);
                  window.addEventListener('message', function(ev) {
                    if (ev && ev.data && ev.data.type === 'portal-theme' && (ev.data.theme === 'light' || ev.data.theme === 'dark')) {
                      localStorage.setItem('x5live-theme', ev.data.theme);
                      applyTheme();
                      window.dispatchEvent(new Event('x5-theme-change'));
                    }
                  });
                } catch (_) {}
              }
            `,
          }}
        />
      </head>
      <body className="min-h-screen bg-idrive-bg text-idrive-text antialiased selection:bg-idrive-cyan/20 selection:text-idrive-cyan">
        <ExtensionErrorFilter />
        {process.env.NEXT_PUBLIC_CUSTOM_NAV_SCRIPT ? (
          <script src={process.env.NEXT_PUBLIC_CUSTOM_NAV_SCRIPT} defer />
        ) : null}
        <Header />
        <div className="flex">
          <Sidebar />
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full min-w-0 overflow-x-hidden space-y-6">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
