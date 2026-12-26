/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_REMOTE_DATASET_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
