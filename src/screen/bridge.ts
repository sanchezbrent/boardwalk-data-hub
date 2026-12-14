/** The dated Boardwalk screen protocol. No credentials or direct network access. */
export type Call =
  | "context.get"
  | "datasets.get"
  | "datasets.saveDraft"
  | "ui.openDraft"
  | "ui.resize";
type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
export class BridgeError extends Error {
  constructor(public readonly code: string) {
    super(
      (
        {
          forbidden:
            "Your Boardwalk permissions do not allow this action. Ask an administrator for access.",
          conflict:
            "Someone changed this dataset. Your entries are still here. Open the saved draft in Boardwalk before continuing.",
          invalid:
            "Boardwalk could not validate this update. Check the values and source dates.",
          "not-found":
            "This dataset is not connected. Ask an administrator to connect the electricity dataset.",
          "rate-limited":
            "Too many requests. Wait a moment before trying again.",
        } as Record<string, string>
      )[code] ??
        "Boardwalk did not confirm this action. Your entries are still here. Check the saved draft in Boardwalk before trying again.",
    );
  }
}

export class ScreenBridge {
  private sequence = 0;
  private pending = new Map<string, Pending>();
  private closed = false;
  private listeners = new Set<(event: Record<string, unknown>) => void>();
  constructor(
    private readonly port: MessagePort,
    private readonly timeout = 10000,
  ) {
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== "object" || Array.isArray(data)) return;
      const reply = data as Record<string, unknown>;
      if (reply.event === "theme" || reply.event === "dataset-changed") {
        this.listeners.forEach((listener) => listener(reply));
        return;
      }
      if (typeof reply.id !== "string") return;
      const request = this.pending.get(reply.id);
      if (!request || typeof reply.ok !== "boolean") return;
      clearTimeout(request.timer);
      this.pending.delete(reply.id);
      if (reply.ok) request.resolve(reply.result);
      else {
        const error = reply.error as Record<string, unknown> | undefined;
        request.reject(
          new BridgeError(
            typeof error?.code === "string" ? error.code : "unavailable",
          ),
        );
      }
    };
    port.onmessageerror = () => this.close();
    port.start();
  }
  call(method: Call, params: Record<string, unknown> = {}): Promise<unknown> {
    if (this.closed || this.pending.size >= 16)
      return Promise.reject(new BridgeError("unavailable"));
    const id = String(++this.sequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new BridgeError("unavailable"));
      }, this.timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.port.postMessage({ id, method, params });
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new BridgeError("unavailable"));
      }
    });
  }
  subscribe(listener: (event: Record<string, unknown>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.port.close();
    this.pending.forEach(({ reject, timer }) => {
      clearTimeout(timer);
      reject(new BridgeError("unavailable"));
    });
    this.pending.clear();
    this.listeners.clear();
  }
}

export function connectScreen(
  surface: Window = window,
  timeout = 5000,
): Promise<ScreenBridge> {
  const nonce = surface.document.querySelector<HTMLMetaElement>(
    'meta[name="boardwalk-nonce"]',
  )?.content;
  if (!nonce || surface.parent === surface)
    return Promise.reject(
      new Error(
        "Open Data Hub from the Boardwalk menu to connect this editor.",
      ),
    );
  return new Promise((resolve, reject) => {
    const stop = () => surface.removeEventListener("message", receive);
    const timer = setTimeout(() => {
      stop();
      reject(
        new Error(
          "This editor could not connect to Boardwalk. Close it and open Data Hub again.",
        ),
      );
    }, timeout);
    function receive(event: MessageEvent) {
      if (
        event.source !== surface.parent ||
        event.data?.type !== "boardwalk:port" ||
        event.ports.length !== 1
      )
        return;
      stop();
      clearTimeout(timer);
      resolve(new ScreenBridge(event.ports[0]!));
    }
    surface.addEventListener("message", receive);
    surface.parent.postMessage(
      { type: "boardwalk:ready", hostApi: "2026-12", nonce },
      "*",
    );
  });
}
