"use client";

import { useEffect } from "react";

/**
 * Filtrează erorile generate de extensiile de browser din Chrome (ex: Urban VPN, adblockere, translatoare)
 * pentru a împiedica ecranul roșu de Next.js Error Overlay să apară din cauza scripturilor externe injectate.
 */
export function ExtensionErrorFilter() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      const isExtension =
        (event.filename && event.filename.includes("chrome-extension://")) ||
        (event.error?.stack && event.error.stack.includes("chrome-extension://")) ||
        (event.message && (event.message.includes("M_ID") || event.message.includes("extension")));

      if (isExtension) {
        event.stopImmediatePropagation();
        event.preventDefault();
        return true;
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const stack =
        typeof event.reason === "object" && event.reason !== null
          ? event.reason.stack
          : String(event.reason);

      if (typeof stack === "string" && stack.includes("chrome-extension://")) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    };

    window.addEventListener("error", handleError, true);
    window.addEventListener("unhandledrejection", handleUnhandledRejection, true);

    return () => {
      window.removeEventListener("error", handleError, true);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection, true);
    };
  }, []);

  return null;
}
