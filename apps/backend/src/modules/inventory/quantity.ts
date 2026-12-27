const SCALE = 1_000_000n;

export function toScaled(value: string): bigint {
  const negative = value.startsWith("-");
  const raw = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = raw.split(".");
  if (fraction.length > 6) {
    throw new Error("Quantity precision is too high");
  }
  const padded = (fraction + "000000").slice(0, 6);
  const scaled = BigInt(whole) * SCALE + BigInt(padded);
  return negative ? -scaled : scaled;
}

export function fromScaled(value: bigint): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / SCALE;
  const fraction = (absolute % SCALE).toString().padStart(6, "0").replace(/0+$/, "");
  const text = fraction ? `${whole.toString()}.${fraction}` : whole.toString();
  return negative ? `-${text}` : text;
}

export function addQuantities(left: string, right: string): string {
  return fromScaled(toScaled(left) + toScaled(right));
}

export function subtractQuantities(left: string, right: string): string {
  return fromScaled(toScaled(left) - toScaled(right));
}

export function compareQuantities(left: string, right: string): number {
  const delta = toScaled(left) - toScaled(right);
  if (delta === 0n) return 0;
  return delta > 0n ? 1 : -1;
}

export function isZeroQuantity(value: string): boolean {
  return toScaled(value) === 0n;
}

export function isNegativeQuantity(value: string): boolean {
  return toScaled(value) < 0n;
}

function divHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new Error("Cannot divide by zero");
  }
  const sign = numerator < 0n !== denominator < 0n ? -1n : 1n;
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  return sign * ((absoluteNumerator + absoluteDenominator / 2n) / absoluteDenominator);
}

export function multiplyQuantities(left: string, right: string): string {
  return fromScaled(divHalfUp(toScaled(left) * toScaled(right), SCALE));
}

export function divideQuantities(left: string, right: string): string {
  return fromScaled(divHalfUp(toScaled(left) * SCALE, toScaled(right)));
}

export function proportionalMinor(totalMinor: number, part: string, whole: string): number {
  const wholeScaled = toScaled(whole);
  if (wholeScaled === 0n) {
    throw new Error("Cannot allocate against a zero quantity");
  }
  if (compareQuantities(part, whole) === 0) return totalMinor;
  return Number(divHalfUp(BigInt(totalMinor) * toScaled(part), wholeScaled));
}

export function unitCostFromTotal(totalMinor: number, quantity: string): number {
  const scaled = toScaled(quantity);
  if (scaled === 0n) {
    throw new Error("Cannot compute unit cost for a zero quantity");
  }
  return Number(divHalfUp(BigInt(totalMinor) * SCALE, scaled));
}

export function taxMinorFromRate(taxableMinor: number, taxRateBps: number): number {
  return Number(divHalfUp(BigInt(taxableMinor) * BigInt(taxRateBps), 10_000n));
}

export function totalCostMinor(quantity: string, unitCostMinor: number): number {
  const numerator = toScaled(quantity) * BigInt(unitCostMinor);
  const half = SCALE / 2n;
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator < 0n ? -numerator : numerator;
  return Number(sign * ((absolute + half) / SCALE));
}

export function weightedAverageCost(
  onHand: string,
  averageCostMinor: number,
  incomingQuantity: string,
  incomingCostMinor: number,
): number {
  const onHandScaled = toScaled(onHand);
  const incomingScaled = toScaled(incomingQuantity);
  const nextOnHand = onHandScaled + incomingScaled;
  if (nextOnHand === 0n) {
    return averageCostMinor;
  }
  const numerator = onHandScaled * BigInt(averageCostMinor) + incomingScaled * BigInt(incomingCostMinor);
  const half = nextOnHand / 2n;
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator < 0n ? -numerator : numerator;
  return Number(sign * ((absolute + half) / nextOnHand));
}
