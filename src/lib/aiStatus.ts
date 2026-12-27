import { useEffect, useState } from "react";
import { AI_EVENT, getServerAIInfo, hasLiveAI, loadAIConfig, probeServerAI, usingServerAI } from "./shacomputec";
import type { AIConfig, ServerAIInfo } from "./shacomputec";

export interface AIStatus {
  /** The connection the app will use now: the user's own key, else the app's server AI. */
  config: AIConfig;
  live: boolean;
  /** True when the user saved their own key on this browser. */
  ownKey: boolean;
  /** State of the app's server AI. */
  server: ServerAIInfo;
}

/** Live AI state that updates as soon as the server check finishes or a key is saved. */
export function useAIStatus(): AIStatus {
  const [, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    window.addEventListener(AI_EVENT, refresh);
    void probeServerAI();
    return () => window.removeEventListener(AI_EVENT, refresh);
  }, []);
  const config = loadAIConfig();
  return {
    config,
    live: hasLiveAI(config),
    ownKey: hasLiveAI(config) && !usingServerAI(config),
    server: getServerAIInfo(),
  };
}
