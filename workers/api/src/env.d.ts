interface Env {
  I18N_RATE_LIMITER: RateLimit;
  PUBLIC_DATA_RATE_LIMITER?: RateLimit;
  SENSEI_JOIN_LIMITER?: RateLimit;
  SENSEI_ROOM: DurableObjectNamespace<import("./sensei-room").SenseiRoom>;
  DAILY_NEWS: DurableObjectNamespace;
}
