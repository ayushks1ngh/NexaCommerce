import { Type, type Static } from "typebox";

/**
 * Some visible text on one line. Control characters are refused; PostgreSQL can't
 * even store the NUL character.
 */
export const line = (maxLength: number, description?: string) =>
  Type.String({ maxLength, pattern: "^(?=.*\\S)[^\\u0000-\\u001F\\u007F]*$", ...(description && { description }) });

export const orNull = <T extends ReturnType<typeof line>>(schema: T) => Type.Union([schema, Type.Null()]);

/** Refuses fields it doesn't list, so a mistyped one isn't silently ignored. */
export const closed = { additionalProperties: false };

export const Id = Type.String({ format: "uuid" });
export const Time = Type.String({ format: "date-time" });

/** "Change this only if it is still the version I saw." */
export const IfMatch = Type.Object({
  "if-match": Type.Optional(Type.String({ pattern: '^"[0-9]{1,9}"$', description: 'The version you changed, for example "3"' })),
});
export const versionIn = (headers: Static<typeof IfMatch>) =>
  headers["if-match"] === undefined ? undefined : Number(headers["if-match"].slice(1, -1));
