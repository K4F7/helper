import { handleDatasetRequest, matchDatasetKey } from "./datasetHandler";
import { FEEDBACK_PATH, handleFeedbackRequest } from "./feedbackHandler";
import { jsonResponse } from "./httpUtils";
import { handlePosthogProxy, isPosthogProxyPath } from "./posthogProxy";
import { handleSyncRequest } from "./syncHandler";

interface WorkerRuntimeEnv extends Env {
  readonly FEEDBACK_WEBHOOK_URL?: string;
}

export default {
  async fetch(
    request: Request,
    env: WorkerRuntimeEnv,
    ctx: ExecutionContext
  ): Promise<Response> {
    try {
      const url = new URL(request.url);

      if (matchDatasetKey(url.pathname)) {
        return await handleDatasetRequest(
          request,
          env.DATASET_BUCKET,
          env.ASSETS
        );
      }

      if (isPosthogProxyPath(url.pathname)) {
        return await handlePosthogProxy(request);
      }

      if (url.pathname === FEEDBACK_PATH) {
        return await handleFeedbackRequest(
          request,
          env.SYNC_KV,
          env.FEEDBACK_IP_LIMITER,
          {
            webhookUrl: env.FEEDBACK_WEBHOOK_URL,
            ctx,
          }
        );
      }

      return await handleSyncRequest(request, env.SYNC_KV, {
        readByIp: env.SYNC_READ_LIMITER,
        writeByKey: env.SYNC_WRITE_KEY_LIMITER,
        writeByIp: env.SYNC_WRITE_IP_LIMITER,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "worker_error",
          method: request.method,
          message: error instanceof Error ? error.message : String(error),
        })
      );

      return jsonResponse({ ok: false, error: "internal_error" }, 500);
    }
  },
} satisfies ExportedHandler<WorkerRuntimeEnv>;
