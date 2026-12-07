/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PASSCODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'virtual:study-data' {
  const manifest: import('./types').StudyManifest;
  export default manifest;
}
