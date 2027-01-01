import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import * as z from "zod/mini";

const ROOT = path.resolve(import.meta.dirname, "..");

const readText = (relPath: string) => readFileSync(path.join(ROOT, relPath), "utf-8");

const ArdEntrySchema = z
  .object({
    identifier: z.string().check(z.minLength(1)),
    displayName: z.string().check(z.minLength(1)),
    type: z.string().check(z.minLength(1)),
    url: z.optional(z.string().check(z.minLength(1))),
    data: z.optional(z.unknown()),
    description: z.optional(z.string().check(z.minLength(1))),
    representativeQueries: z
      .array(z.string().check(z.minLength(1)))
      .check(z.minLength(2), z.maxLength(5)),
  })
  .check(
    z.refine(
      (entry) => (entry.url !== undefined) !== (entry.data !== undefined),
      "Each ARD entry must define exactly one of url or data"
    ),
    z.refine(
      (entry) => entry.identifier.startsWith("urn:air:pick.sein.moe:"),
      "ARD entry identifier must use the pick.sein.moe urn:air prefix"
    )
  );

const ArdManifestSchema = z.object({
  specVersion: z.string().check(z.regex(/^\d+\.\d+$/u)),
  host: z.object({
    displayName: z.string().check(z.minLength(1)),
    identifier: z.string().check(z.minLength(1)),
  }),
  entries: z.array(ArdEntrySchema).check(z.minLength(1)),
});

const JsonLdGraphSchema = z.object({
  "@context": z.literal("https://schema.org"),
  "@graph": z.array(z.record(z.string(), z.unknown())).check(z.minLength(1)),
});

describe("SEO and agent discovery static assets", () => {
  it("provides a strict RFC 9309 robots.txt without unknown directives", () => {
    const robots = readText("public/robots.txt");
    const allowedDirectives = new Set(["user-agent", "allow", "disallow", "sitemap"]);

    for (const rawLine of robots.split(/\r?\n/u)) {
      const line = rawLine.trim();

      if (line === "" || line.startsWith("#")) {
        continue;
      }

      const sep = line.indexOf(":");
      expect(sep).toBeGreaterThan(0);
      const directive = line.slice(0, sep).trim().toLowerCase();
      expect(allowedDirectives.has(directive)).toBeTruthy();
    }

    expect(robots).toContain("Sitemap: https://pick.sein.moe/sitemap.xml");
    expect(robots).toContain("Disallow: /api/");
  });

  it("provides a valid sitemap.xml referencing the canonical origin", () => {
    const sitemap = readText("public/sitemap.xml");

    expect(sitemap).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap).toContain("<loc>https://pick.sein.moe/</loc>");
    expect(sitemap).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/u);
  });

  it("provides a UTF-8 BOM-free llms.txt with H1, blockquote summary, and links", () => {
    const raw = readText("public/llms.txt");

    expect(raw.startsWith("\uFEFF")).toBeFalsy();
    expect(raw.startsWith("# ")).toBeTruthy();
    expect(raw).toMatch(/^> /mu);
    expect(raw).toContain("https://pick.sein.moe/");
    expect(raw).toContain("江西财经大学");
    expect([...raw.matchAll(/\[[^\]]+\]\(https?:\/\/[^)]+\)/gu)].length).toBeGreaterThanOrEqual(4);
  });

  it("publishes identical valid ARD manifests at ard.json and ai-catalog.json", () => {
    const ardRaw = readText("public/.well-known/ard.json");
    const catalogRaw = readText("public/.well-known/ai-catalog.json");

    expect(ardRaw).toBe(catalogRaw);

    const parsed = ArdManifestSchema.parse(JSON.parse(ardRaw));
    const ids = parsed.entries.map((entry) => entry.identifier);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("declares expected headers for discovery assets in public/_headers", () => {
    const headers = readText("public/_headers");

    expect(headers).toContain('Link: </.well-known/ard.json>; rel="ard"');
    expect(headers).toContain("/llms.txt");
    expect(headers).toContain("/.well-known/ard.json");
    expect(headers).toContain("/.well-known/ai-catalog.json");
    expect(headers).toContain("Content-Type: text/plain; charset=utf-8");
    expect(headers).toContain("Content-Type: application/json; charset=utf-8");
  });

  it("wires canonical, ARD link, OG tags, JSON-LD, and noscript overview in index.html", () => {
    const html = readText("index.html");

    expect(html).toContain('<link rel="canonical" href="https://pick.sein.moe/" />');
    expect(html).toContain('<link rel="ard" href="/.well-known/ard.json" />');
    expect(html).toContain('property="og:image" content="https://pick.sein.moe/og-image.png"');
    expect(html).toContain("<title>江财选课助手 · 江西财经大学选课排表与冲突检测</title>");
    expect(html).toContain("<noscript>");
    expect(existsSync(path.join(ROOT, "public/og-image.png"))).toBeTruthy();

    const ldMatch = /<script type="application\/ld\+json">(?<payload>[\s\S]*?)<\/script>/u.exec(
      html
    );
    expect(ldMatch?.groups?.payload).toBeDefined();

    const parsed = JsonLdGraphSchema.safeParse(JSON.parse(ldMatch?.groups?.payload ?? "{}"));
    expect(parsed.success).toBeTruthy();
  });
});
