/// <reference types="vite/client" />

declare module 'virtual:study-data' {
  const manifest: import('./types').StudyManifest;
  export default manifest;
}
