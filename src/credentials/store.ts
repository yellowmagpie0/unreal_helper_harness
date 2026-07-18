import { AsyncEntry } from "@napi-rs/keyring";

export interface CredentialStore {
  set(id: string, secret: string): Promise<void>;
  get(id: string): Promise<string | undefined>;
  delete(id: string): Promise<boolean>;
}

export class KeyringCredentialStore implements CredentialStore {
  constructor(private readonly service = "unreal-helper") {}

  private entry(id: string): AsyncEntry {
    return new AsyncEntry(this.service, id);
  }

  async set(id: string, secret: string): Promise<void> {
    if (!secret) throw new Error("Credential cannot be empty");
    try {
      await this.entry(id).setPassword(secret);
    } catch (error) {
      throw new Error("The operating-system credential store is unavailable; plaintext fallback is disabled", { cause: error });
    }
  }

  async get(id: string): Promise<string | undefined> {
    try {
      return await this.entry(id).getPassword();
    } catch (error) {
      throw new Error("The operating-system credential store is unavailable", { cause: error });
    }
  }

  async delete(id: string): Promise<boolean> {
    try {
      return await this.entry(id).deleteCredential();
    } catch (error) {
      if (error instanceof Error && /no entry/iu.test(error.message)) return false;
      throw new Error("The operating-system credential store is unavailable", { cause: error });
    }
  }
}

export class EnvironmentCredentialStore implements CredentialStore {
  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}
  async set(): Promise<void> { throw new Error("Environment credentials are read-only"); }
  async get(id: string): Promise<string | undefined> { return this.env[id]; }
  async delete(): Promise<boolean> { throw new Error("Environment credentials are read-only"); }
}

