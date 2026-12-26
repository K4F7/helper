import { handleDatasetRequest, matchDatasetKey } from './datasetHandler';
import { handleSyncRequest, jsonResponse } from './syncHandler';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (matchDatasetKey(url.pathname)) {
        return await handleDatasetRequest(request, env.DATASET_BUCKET, env.ASSETS);
      }
      return await handleSyncRequest(request, env.SYNC_KV, {
        readByIp: env.SYNC_READ_LIMITER,
        writeByKey: env.SYNC_WRITE_KEY_LIMITER,
        writeByIp: env.SYNC_WRITE_IP_LIMITER,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'worker_error',
          method: request.method,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
      return jsonResponse({ ok: false, error: 'internal_error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
