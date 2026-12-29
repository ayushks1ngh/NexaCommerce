import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Type } from "typebox";

// Every error leaves the service in one format, RFC 9457 (docs/API.md, 2.5).
// `code` is what clients act on. `detail` is written for people, and is only ever
// text from this file or a route: never a message from the database or a library.

export type FieldError = { field: string; code: string; message: string };

export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
    readonly errors?: FieldError[],
  ) {
    super(detail);
  }
}

const TITLES: Record<number, string> = {
  400: "Bad request",
  401: "Sign-in required",
  403: "Not allowed",
  404: "Not found",
  409: "Conflict",
  412: "Changed meanwhile",
  413: "Request too large",
  415: "Unsupported media type",
  422: "Request validation failed",
  429: "Too many requests",
  500: "Unexpected error",
  502: "Temporarily unavailable",
  503: "Temporarily unavailable",
  504: "Took too long",
};

export function sendProblem(req: FastifyRequest, reply: FastifyReply, p: Problem) {
  if (p.status === 401) reply.header("www-authenticate", "Bearer");
  if (p.status === 503) reply.header("retry-after", "5");
  return reply
    .code(p.status)
    .type("application/problem+json")
    .send({
      type: "about:blank",
      title: TITLES[p.status] ?? "Error",
      status: p.status,
      code: p.code,
      detail: p.detail,
      traceId: req.id,
      ...(p.errors && { errors: p.errors }),
    });
}

const MESSAGES: Record<string, string> = {
  required: "This field is required.",
  additionalProperties: "This field is not known or can't be changed.",
  minProperties: "Send at least one field to change.",
  maxLength: "This is too long.",
  pattern: "This can't be blank or have line breaks in it.",
  enum: "This is not one of the accepted values.",
};

/** Turn a schema failure into errors that name the field. The value isn't repeated. */
function fromValidation(error: FastifyError): Problem {
  const all = (error.validation ?? []).map((v) => {
    const params = v.params as { missingProperty?: string; additionalProperty?: string };
    const path = v.instancePath.slice(1).replaceAll("/", ".");
    const child = params.missingProperty ?? params.additionalProperty;
    return {
      field: [path, child].filter(Boolean).join("."),
      code: v.keyword.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase(),
      message: MESSAGES[v.keyword] ?? "This value isn't valid.",
    };
  });
  // "Text or null" fails once per option. The first says it best.
  const errors = all.filter((e, i) => all.findIndex((other) => other.field === e.field) === i);
  // The path or the query is part of the address; the body is the content.
  return error.validationContext === "body"
    ? new Problem(422, "VALIDATION_ERROR", "One or more fields are invalid.", errors)
    : new Problem(400, "INVALID_PARAMETER", "The address of the request isn't valid.", errors);
}

export function handleErrors(app: FastifyInstance) {
  app.setNotFoundHandler((req, reply) =>
    sendProblem(req, reply, new Problem(404, "NOT_FOUND", "There is nothing at this address.")),
  );
  app.setErrorHandler((error: FastifyError, req, reply) => {
    if (error instanceof Problem) return sendProblem(req, reply, error);
    if (error.validation) return sendProblem(req, reply, fromValidation(error));
    // What Fastify itself refuses: malformed JSON, a body that is too large, …
    if (error.statusCode && error.statusCode < 500) {
      return sendProblem(req, reply, new Problem(error.statusCode, "BAD_REQUEST", "The request can't be read."));
    }
    req.log.error({ failure: describe(error) }, "request failed");
    return sendProblem(req, reply, new Problem(500, "INTERNAL_ERROR", "Something went wrong on our side."));
  });
}

/**
 * What the log may know about an unexpected error. Database errors quote the
 * query's values, here names and addresses, so of those only the code and the
 * place are kept.
 */
export function describe(error: unknown) {
  if (!(error instanceof Error)) return { name: typeof error };
  const cause = error.cause instanceof Error ? error.cause : error;
  const { code, constraint_name } = cause as { code?: string; constraint_name?: string };
  return {
    name: cause.name,
    code,
    constraint: constraint_name,
    at: (error.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 8).map((line) => line.trim()),
  };
}

export const ProblemSchema = Type.Object(
  {
    type: Type.String(),
  title: Type.String(),
  status: Type.Integer(),
  code: Type.String(),
  detail: Type.String(),
  traceId: Type.String(),
  errors: Type.Optional(
    Type.Array(Type.Object({ field: Type.String(), code: Type.String(), message: Type.String() })),
  ),
  },
  { $id: "Problem" },
);
