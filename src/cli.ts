#!/usr/bin/env bun

import { Command } from "commander";
import { APP_NAME, APP_VERSION } from "./version.ts";

export function createProgram(): Command {
  return new Command()
    .name(APP_NAME)
    .description("A policy-controlled Unreal Engine content agent")
    .version(APP_VERSION)
    .argument("[project]", "A .uproject file or directory")
    .option("--profile <profile>", "Provider profile", "local")
    .option("--config <path>", "Additional configuration file")
    .action((_project: string | undefined, options: { profile: string }) => {
      process.stdout.write(`${APP_NAME} ${APP_VERSION} (${options.profile})\n`);
    });
}

if (import.meta.main) {
  await createProgram().parseAsync(process.argv);
}

