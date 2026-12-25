// Amounts are exact decimals as text, "19.99". Calculated in whole cents, because
// 0.1 + 0.2 isn't 0.3 in floating point.

const toCents = (amount: string) => BigInt(amount.replace(".", ""));
const toAmount = (cents: bigint) => {
  const digits = cents.toString().padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

export const times = (amount: string, quantity: number) => toAmount(toCents(amount) * BigInt(quantity));
export const minus = (a: string, b: string) => toAmount(toCents(a) - toCents(b));
/** Below zero if `a` is less, zero if equal. */
export const compare = (a: string, b: string) => Number(toCents(a) - toCents(b));
export const sum = (amounts: string[]) => toAmount(amounts.reduce((total, a) => total + toCents(a), 0n));
