import { useCallback, useEffect, useState } from "react";
import { getLicenseState } from "./license";
import type { LicenseState } from "./license";

/** Load the license state and reload it when a key is activated. */
export function useLicenseState(): { license: LicenseState | null; reload: () => void } {
  const [license, setLicense] = useState<LicenseState | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => {
      void getLicenseState().then((next) => {
        if (live) setLicense(next);
      });
    };
    load();
    const onLicense = () => load();
    window.addEventListener("sunrise:license", onLicense);
    return () => {
      live = false;
      window.removeEventListener("sunrise:license", onLicense);
    };
  }, [tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { license, reload };
}
