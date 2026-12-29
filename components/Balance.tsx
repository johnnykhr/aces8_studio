import { useState, useEffect } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { api } from "../lib/client";
export function Balance() {
  const [tick, refresh] = useState(0),
    [info, set] = useState<{ label: string; time?: string }>(),
    [loading, load] = useState(true);
  useEffect(() => {
    let current = true;
    load(true);
    api("balance")
      .then(({ balance }) => {
        if (current)
          set(
            balance === null
              ? { label: "Not connected" }
              : {
                  label:
                    "US$" +
                    balance.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4,
                    }),
                  time: new Date().toLocaleTimeString("en-MY", {
                    timeZone: "Asia/Kuching",
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                },
          );
      })
      .catch(() => {
        if (current) set({ label: "Balance unavailable" });
      })
      .finally(() => {
        if (current) load(false);
      });
    return () => {
      current = false;
    };
  }, [tick]);
  return (
    <div className="waveBalance">
      <Wallet />
      <span>WaveSpeed credits</span>
      <strong aria-live="polite">{loading ? "Checking…" : info?.label}</strong>
      {info?.time && !loading && <small>Checked {info.time} MYT</small>}
      <button
        type="button"
        aria-label="Refresh WaveSpeed balance"
        title="Refresh balance"
        disabled={loading}
        onClick={() => refresh(tick + 1)}
      >
        <RefreshCw />
      </button>
    </div>
  );
}
