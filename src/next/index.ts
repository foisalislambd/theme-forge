import fs from "node:fs";
import { loadConfig } from "../core/config";
import { scanProject } from "../core/scanner";
import { applyEdits } from "../core/writer";
import { Builder, type BuildEvent } from "../core/builder";
import { saveUpload, resolvePublicImage, listImages } from "../core/images";
import type { ResolvedConfig, EditRequest, UserConfig } from "../core/types";

/**
 * Module-level singletons keyed by project root so that the build process and
 * its SSE log stream share the same Builder across separate route invocations.
 */
const builders = new Map<string, Builder>();

function getBuilder(config: ResolvedConfig): Builder {
  let b = builders.get(config.projectRoot);
  if (!b) {
    b = new Builder(config);
    builders.set(config.projectRoot, b);
  }
  return b;
}

const json = (data: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  ico: "image/x-icon",
  bmp: "image/bmp",
};

/** Extract the action segments after `.../theme-forge/`. */
function actionFromUrl(url: string): string {
  const { pathname } = new URL(url);
  const marker = "/theme-forge/";
  const idx = pathname.indexOf(marker);
  if (idx === -1) {
    // Fallback: take everything after the last "theme-forge".
    const i2 = pathname.lastIndexOf("theme-forge");
    return i2 === -1 ? "" : pathname.slice(i2 + "theme-forge".length).replace(/^\/+/, "");
  }
  return pathname.slice(idx + marker.length).replace(/\/+$/, "");
}

export interface ThemeForgeHandlers {
  GET: (req: Request) => Promise<Response>;
  POST: (req: Request) => Promise<Response>;
}

/**
 * Create Next.js App Router route handlers for Theme Forge.
 *
 * Mount in `app/api/theme-forge/[...tf]/route.ts`:
 *
 *   import { createThemeForgeHandlers } from "theme-forge/next";
 *   export const { GET, POST } = createThemeForgeHandlers();
 *   export const dynamic = "force-dynamic";
 */
export function createThemeForgeHandlers(
  overrides: UserConfig = {}
): ThemeForgeHandlers {
  const getConfig = () => loadConfig(process.cwd(), overrides);

  async function GET(req: Request): Promise<Response> {
    const config = getConfig();
    const action = actionFromUrl(req.url);

    switch (action) {
      case "config":
        return json({
          projectRoot: config.projectRoot,
          root: config.root,
          buildCommand: config.buildCommand,
          previewCommand: config.previewCommand,
          configPath: config.configPath,
        });

      case "content": {
        const result = await scanProject(config);
        return json(result);
      }

      case "images":
        return json({ images: listImages(config) });

      case "image": {
        const url = new URL(req.url).searchParams.get("path") ?? "";
        if (/^https?:\/\//i.test(url)) return Response.redirect(url, 302);
        const abs = resolvePublicImage(config, url);
        if (!abs) return new Response(null, { status: 404 });
        const ext = abs.split(".").pop()?.toLowerCase() ?? "";
        const buf = fs.readFileSync(abs);
        return new Response(new Uint8Array(buf), {
          headers: { "Content-Type": MIME[ext] ?? "application/octet-stream" },
        });
      }

      case "build/stream":
        return buildStream(getBuilder(config));

      default:
        return json({ error: `Unknown GET action: ${action}` }, { status: 404 });
    }
  }

  async function POST(req: Request): Promise<Response> {
    const config = getConfig();
    const action = actionFromUrl(req.url);

    switch (action) {
      case "save": {
        const body = await req.json().catch(() => ({}));
        const edits = (body?.edits ?? []) as EditRequest[];
        if (!Array.isArray(edits))
          return json({ error: "edits must be an array" }, { status: 400 });
        return json(applyEdits(config, edits));
      }

      case "upload": {
        const body = await req.json().catch(() => ({}));
        const { fileName, dataUrl } = body ?? {};
        if (!fileName || !dataUrl)
          return json({ error: "fileName and dataUrl required" }, { status: 400 });
        try {
          return json(saveUpload(config, fileName, dataUrl));
        } catch (err) {
          return json({ error: (err as Error).message }, { status: 500 });
        }
      }

      case "build": {
        const body = await req.json().catch(() => ({}));
        const builder = getBuilder(config);
        if (builder.running)
          return json({ error: "A build is already running" }, { status: 409 });
        const started = builder.start(body?.command);
        return json({ started, running: builder.running });
      }

      case "build/stop": {
        getBuilder(config).stop();
        return json({ stopped: true });
      }

      default:
        return json({ error: `Unknown POST action: ${action}` }, { status: 404 });
    }
  }

  return { GET, POST };
}

function buildStream(builder: Builder): Response {
  const encoder = new TextEncoder();
  let onEvent: ((evt: BuildEvent) => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`));
      onEvent = (evt: BuildEvent) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(evt)}\n\n`));
        } catch {
          /* stream closed */
        }
      };
      builder.on("event", onEvent);
    },
    cancel() {
      if (onEvent) builder.off("event", onEvent);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
