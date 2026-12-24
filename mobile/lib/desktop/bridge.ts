/** What the Windows app adds to the page. It is missing on phones and in a browser. */
export type DesktopBridge = {
  version: string;
  apiUrl: string;
  authUrl: string;
  /** Kept encrypted for the Windows account. It reads at once, like localStorage. */
  store: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
  };
  sql: (name: string, action: "open" | "exec" | "run" | "get" | "all" | "close" | "delete", sql?: string, params?: unknown[]) => Promise<SqlReply>;
  /** Both ask where to save. False when the person cancels. */
  saveFile: (name: string, content: string | Uint8Array) => Promise<boolean>;
  savePdf: (name: string, html: string) => Promise<boolean>;
  update: {
    status: () => Promise<UpdateStatus>;
    onStatus: (listener: (status: UpdateStatus) => void) => () => void;
    check: () => Promise<void>;
    install: () => Promise<void>;
  };
};

export type SqlReply = { ok: true; value: unknown } | { ok: false; message: string };

export type UpdateStatus = { state: "idle" | "checking" | "downloading" | "ready"; version: string | null };

export function desktop(): DesktopBridge | null {
  return (globalThis as { zemenDesktop?: DesktopBridge }).zemenDesktop ?? null;
}

/**
 * The page is not on the server's address, so a browser would refuse its requests. The app's own
 * process sends them instead, and only to these two servers.
 */
function sendThroughApp(bridge: DesktopBridge) {
  const direct = globalThis.fetch.bind(globalThis);
  const routes: [string, string][] = [
    [`${bridge.apiUrl}/`, `${location.origin}/__api/`],
    [`${bridge.authUrl}/`, `${location.origin}/__auth/`],
  ];
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const route = routes.find(([server]) => url.startsWith(server));
    if (!route) return direct(input, init);
    const target = route[1] + url.slice(route[0].length);
    return direct(input instanceof Request ? new Request(target, input) : target, init);
  };
}

const bridge = desktop();
if (bridge && typeof location !== "undefined") sendThroughApp(bridge);
