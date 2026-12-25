import { Type } from "typebox";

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
