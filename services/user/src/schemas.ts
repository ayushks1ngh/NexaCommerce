import { Type, type Static } from "typebox";
import { COUNTRIES } from "./countries.js";

// What goes in and out of the API. These schemas check requests, limit what a
// response can contain and produce openapi.json, so the three can't disagree.
// They are separate from the tables on purpose: a new column stays private until
// somebody adds it here.

// Some visible text on one line. Control characters are refused; PostgreSQL can't
// even store the NUL character.
const line = (maxLength: number, description?: string) =>
  Type.String({ maxLength, pattern: "^(?=.*\\S)[^\\u0000-\\u001F\\u007F]*$", ...(description && { description }) });
const orNull = <T extends ReturnType<typeof line>>(schema: T) => Type.Union([schema, Type.Null()]);
const closed = { additionalProperties: false };

const Id = Type.String({ format: "uuid" });
const Time = Type.String({ format: "date-time" });
const Status = Type.Enum(["active", "suspended"]);

export const Profile = Type.Object({
  id: Id,
  displayName: orNull(line(100)),
  status: Status,
  createdAt: Time,
  updatedAt: Time,
});

export const ProfileChanges = Type.Object({ displayName: orNull(line(100)) }, closed);

const addressFields = {
  recipientName: line(100),
  line1: line(200),
  line2: orNull(line(200)),
  city: line(100),
  region: orNull(line(100, "State, province or region, where the country has them")),
  postalCode: orNull(line(20, "Not every country has postal codes")),
  countryCode: Type.Enum(COUNTRIES, { description: "ISO 3166-1 alpha-2" }),
};
const isDefault = Type.Literal(true, {
  description: "Make this the default address. To stop using it as the default, choose another one.",
});

export const Address = Type.Object({
  id: Id,
  ...addressFields,
  isDefault: Type.Boolean(),
  createdAt: Time,
  updatedAt: Time,
});

export const NewAddress = Type.Object(
  {
    ...addressFields,
    line2: Type.Optional(addressFields.line2),
    region: Type.Optional(addressFields.region),
    postalCode: Type.Optional(addressFields.postalCode),
    isDefault: Type.Optional(isDefault),
  },
  closed,
);
export type NewAddress = Static<typeof NewAddress>;

export const AddressChanges = Type.Partial(Type.Object({ ...addressFields, isDefault }), {
  ...closed,
  minProperties: 1,
});
export type AddressChanges = Static<typeof AddressChanges>;

export const AddressList = Type.Object({ items: Type.Array(Address) });
export const AddressId = Type.Object({ addressId: Id });

export const UserSummary = Type.Object({ ...Profile.properties, email: Type.Union([Type.String(), Type.Null()]) });

export const UserSearch = Type.Object(
  {
    q: Type.Optional(line(320, "Start of the email address")),
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
    cursor: Type.Optional(Id),
  },
  closed,
);

export const UserPage = Type.Object({
  items: Type.Array(UserSummary),
  page: Type.Object({ nextCursor: Type.Union([Id, Type.Null()]), hasMore: Type.Boolean() }),
});
export const UserId = Type.Object({ userId: Id });
export const StatusChange = Type.Object({ status: Status, reason: line(500, "Kept with the change") }, closed);

export const Problem = Type.Object(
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
