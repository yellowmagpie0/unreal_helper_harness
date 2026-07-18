import { homedir } from "node:os";
import { join } from "node:path";

export interface AppPaths {
  configDir: string;
  dataDir: string;
  stateDir: string;
}

export function resolveAppPaths(
  platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
): AppPaths {
  if (platform === "win32") {
    const appData = env.APPDATA ?? join(home, "AppData", "Roaming");
    const localAppData = env.LOCALAPPDATA ?? join(home, "AppData", "Local");
    return {
      configDir: join(appData, "UnrealHelper"),
      dataDir: join(localAppData, "UnrealHelper"),
      stateDir: join(localAppData, "UnrealHelper"),
    };
  }

  return {
    configDir: env.XDG_CONFIG_HOME
      ? join(env.XDG_CONFIG_HOME, "unreal-helper")
      : join(home, ".config", "unreal-helper"),
    dataDir: env.XDG_DATA_HOME
      ? join(env.XDG_DATA_HOME, "unreal-helper")
      : join(home, ".local", "share", "unreal-helper"),
    stateDir: env.XDG_STATE_HOME
      ? join(env.XDG_STATE_HOME, "unreal-helper")
      : join(home, ".local", "state", "unreal-helper"),
  };
}

