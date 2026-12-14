interface Env {
  I18N_RATE_LIMITER: RateLimit;
  PUBLIC_DATA_RATE_LIMITER?: RateLimit;
  SENSEI_JOIN_LIMITER?: RateLimit;
  SENSEI_AI_LIMITER?: RateLimit;
  DAILY_NEWS: DurableObjectNamespace;
}

declare namespace Cloudflare {
  interface GlobalProps {
    durableNamespaces: "DailyNewsFeed" | "SenseiRoom";
  }
}
