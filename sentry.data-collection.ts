import type * as Sentry from "@sentry/nextjs";

// @sentry/nextjs v11 collects user info, cookies, headers, request/response bodies,
// URL query params and DB query data by default (v10 sent none of it by default).
// VarTracker handles client names, signatures, emails, passwords and signing tokens
// in URLs, so every category is turned off here. Errors and stack traces still report.
// Change a line only on purpose, after checking what that category would send.
export const dataCollection: NonNullable<Parameters<typeof Sentry.init>[0]>["dataCollection"] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};
