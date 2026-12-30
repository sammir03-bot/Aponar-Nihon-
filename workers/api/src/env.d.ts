interface Env {
  I18N_RATE_LIMITER: RateLimit;
  PUBLIC_DATA_RATE_LIMITER?: RateLimit;
  SENSEI_JOIN_LIMITER?: RateLimit;
  SENSEI_AI_LIMITER?: RateLimit;
  /* Phase 1B: optional so the tutor falls back to keyword-only
   * retrieval wherever the Vectorize index is not bound yet. */
  TUTOR_VECTORIZE?: VectorizeIndex;
  DAILY_NEWS: DurableObjectNamespace;
}

declare namespace Cloudflare {
  interface GlobalProps {
    durableNamespaces: "DailyNewsFeed" | "SenseiRoom";
  }
}
