import * as Sentry from "@sentry/nextjs";
import { dataCollection, scrubHooks } from "./sentry.data-collection";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  tracesSampleRate: 0.2,
  enabled: process.env.NODE_ENV === "production",
  dataCollection,
  ...scrubHooks,
});
