import { Problem } from "@nexacommerce/service-kit";

// Where a page ended: the sorting value and ID of its last product. The next page
// starts after that, so products added meanwhile can't shift anything. It also
// names the sorting, because a price means nothing in a list sorted by date.

type Position = { sort: string; value: string; id: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const VALUE = { price: /^\d{1,10}\.\d{2}$/, time: /^\d{4}-\d\d-\d\d[ T][\d:.]+(Z|\+00)$/ };

export const encodeCursor = (p: Position) =>
  Buffer.from(JSON.stringify([p.sort, p.value, p.id])).toString("base64url");

export function decodeCursor(cursor: string, sort: string): Position {
  try {
    const [from, value, id] = JSON.parse(Buffer.from(cursor, "base64url").toString()) as string[];
    const form = sort.endsWith("price") ? VALUE.price : VALUE.time;
    if (from === sort && form.test(value!) && UUID.test(id!)) return { sort, value: value!, id: id! };
  } catch {
    // Not ours. Answered below.
  }
  throw new Problem(400, "INVALID_CURSOR", "This cursor doesn't belong to this list.");
}
