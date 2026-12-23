import { ZodError } from "zod";
import { type RouteQuery, eventSchema, routeSchema } from "./domain";
import { Store } from "./store";
import { syncCodexProjectNames, type CodexProject } from "./project-names";

export type CodexHealth = {
  installedVersion: string | null;
  hooksSupported: boolean;
  hooksEnabled: boolean;
  hooksConfigured: boolean;
  hookEventsConfigured: string[];
  rolloutsAvailable: boolean;
  pendingHookEvents: number;
  exclusionManifestReady: boolean;
  appServerAvailable: boolean;
};
type Adapter = {
  readCodexProjects(options?: {
    codexHome?: string;
  }): Promise<{ available: boolean; source: string; projects: CodexProject[] }>;
  codexHealth(options: { dataDir: string }): Promise<CodexHealth>;
  scanCodexSessions(options: {
    dataDir: string;
    state: unknown;
    onEvent: (event: unknown) => void;
    isExcluded: (candidate: RouteQuery) => boolean;
  }): Promise<{
    state: unknown;
    filesScanned: number;
    eventsEmitted: number;
    skippedLargeLines: number;
  }>;
  drainHookSpool(options: SpoolOptions): Promise<Collected>;
};
export type SpoolOptions = {
  dataDir: string;
  onEvent: (event: unknown) => void;
  isExcluded: (candidate: RouteQuery) => boolean;
};
export type Collected = {
  eventsEmitted: number;
  eventsDiscarded: number;
  eventsPending: number;
};

/** What every collector needs from the store: a last exclusion check and a validated way in. */
export function collector(store: Store): Omit<SpoolOptions, "dataDir"> {
  return {
    isExcluded(candidate) {
      const query = routeSchema.safeParse(candidate);
      return (
        query.success && store.resolve(query.data)?.visibility === "excluded"
      );
    },
    onEvent(raw) {
      const parsed = eventSchema.safeParse(raw);
      if (!parsed.success) return;
      try {
        store.insertEvents([parsed.data]);
      } catch (error) {
        // An event the store can never accept must not hold up the ones behind it.
        if (!(error instanceof ZodError)) throw error;
      }
    },
  };
}

export async function loadCodex(
  store: Store,
  dataDir: string,
  changed: (health?: CodexHealth) => void,
) {
  const moduleUrl = new URL(
    "../integrations/codex/adapter.mjs",
    import.meta.url,
  ).href;
  const adapter: Adapter = await import(moduleUrl);
  let cachedHealth: CodexHealth | undefined;
  let checkedAt = 0;
  let checking: Promise<CodexHealth> | undefined;
  let working: Promise<unknown> | undefined;
  let workingManual = false;
  const health = async () => {
    if (checking) return checking;
    if (cachedHealth && Date.now() - checkedAt < 30_000) {
      return {
        ...cachedHealth,
        scanEnabled: Boolean(
          store.get<boolean>("settings", "codexScanEnabled"),
        ),
        collectionError:
          store.get("settings", "codex-collection-error") || null,
        projectCatalog:
          store.get("settings", "codex-project-catalog-health") || null,
      };
    }
    checking = adapter
      .codexHealth({ dataDir })
      .then((result) => {
        cachedHealth = result;
        checkedAt = Date.now();
        changed(result);
        return result;
      })
      .finally(() => {
        checking = undefined;
      });
    return {
      ...(await checking),
      scanEnabled: Boolean(store.get<boolean>("settings", "codexScanEnabled")),
      collectionError: store.get("settings", "codex-collection-error") || null,
      projectCatalog:
        store.get("settings", "codex-project-catalog-health") || null,
    };
  };
  const { isExcluded, onEvent } = collector(store);
  const scan = (manuallyRequested = false): Promise<unknown> => {
    if (working)
      return manuallyRequested && !workingManual
        ? working.then(() => scan(true))
        : working;
    workingManual = manuallyRequested;
    working = (async () => {
      const settings = await health();
      const catalog = await adapter.readCodexProjects();
      const naming = catalog.available
        ? syncCodexProjectNames(store, catalog.projects)
        : { projects: 0, updated: 0, created: 0 };
      store.put("settings", "codex-project-catalog-health", {
        available: catalog.available,
        source: catalog.source,
        projects: naming.projects,
        checkedAt: new Date().toISOString(),
      });
      if (naming.updated) changed(cachedHealth);
      const spool = await adapter.drainHookSpool({
        dataDir,
        isExcluded,
        onEvent,
      });
      if (
        !manuallyRequested &&
        !store.get<boolean>("settings", "codexScanEnabled")
      ) {
        if (spool.eventsEmitted || spool.eventsDiscarded) changed(cachedHealth);
        store.put("settings", "codex-collection-error", null);
        return { spool, naming };
      }
      const previous = store.get("settings", "codexScanState");
      const { state, ...report } = await adapter.scanCodexSessions({
        dataDir,
        state: previous,
        isExcluded,
        onEvent,
      });
      store.cleanScanState(state);
      store.prune();
      if (
        report.eventsEmitted ||
        spool.eventsEmitted ||
        manuallyRequested ||
        !settings.rolloutsAvailable
      )
        changed(cachedHealth);
      store.put("settings", "codex-collection-error", null);
      return { ...report, spool, naming };
    })()
      .catch((error) => {
        store.put(
          "settings",
          "codex-collection-error",
          "Local collection is paused after an error; last known assignments are retained. Check project policies and integration compatibility.",
        );
        changed(cachedHealth);
        throw error;
      })
      .finally(() => {
        working = undefined;
        workingManual = false;
      });
    return working;
  };
  return { health, scan, wait: () => Promise.allSettled([working, checking]) };
}
