import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dir, "..", "..");

describe("project licensing", () => {
  test("declares the standard MIT grant in source and package metadata", async () => {
    const license = await readFile(join(repositoryRoot, "LICENSE"), "utf8");
    const packageMetadata = JSON.parse(await readFile(join(repositoryRoot, "package.json"), "utf8")) as { license?: string };
    expect(license).toStartWith("MIT License\n\nCopyright (c) 2026 yellowmagpie0");
    expect(license).toContain("Permission is hereby granted, free of charge, to any person obtaining a copy");
    expect(license).toContain("THE SOFTWARE IS PROVIDED \"AS IS\"");
    expect(packageMetadata.license).toBe("MIT");
  });

  test("keeps third-party terms visible in documentation and release artifacts", async () => {
    const notices = await readFile(join(repositoryRoot, "THIRD_PARTY_NOTICES.md"), "utf8");
    const packageScript = await readFile(join(repositoryRoot, "scripts", "package-release.ts"), "utf8");
    const releaseWorkflow = await readFile(join(repositoryRoot, ".github", "workflows", "release.yml"), "utf8");
    expect(notices).toContain("does not relicense third-party software");
    expect(notices).toContain("Apache-2.0");
    expect(notices).toContain("Unreal Engine");
    expect(packageScript).toContain('["LICENSE", "THIRD_PARTY_NOTICES.md"]');
    expect(releaseWorkflow).toContain("dist/LICENSE");
    expect(releaseWorkflow).toContain("dist/THIRD_PARTY_NOTICES.md");
  });
});
