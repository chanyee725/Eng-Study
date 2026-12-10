/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PASSCODE?: string;
  /** Default Apps Script web app URL (.../exec) */
  readonly VITE_SCRIPT_URL?: string;
  readonly VITE_SCRIPT_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
