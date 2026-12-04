/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ORS_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Bridge from electron/preload.js. Absent when running in a plain browser. */
interface Window {
  jobz?: {
    pickFolder: () => Promise<string | null>;
  };
}
