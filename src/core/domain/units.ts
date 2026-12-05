import type { UnitSystem } from "@/core/types/common";

/**
 * Unit conversion — canonical storage unit is metric (kg, cm, ml); display
 * converts per the profile's unit system. Pure, deterministic, explainable.
 */

export const KG_PER_LB = 0.45359237 as const;
export const CM_PER_INCH = 2.54 as const;
export const ML_PER_FLOZ_US = 29.5735295625 as const;

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function kgToLb(kg: number): number {
  return round(kg / KG_PER_LB, 1);
}

export function lbToKg(lb: number): number {
  return round(lb * KG_PER_LB, 2);
}

export function cmToInch(cm: number): number {
  return round(cm / CM_PER_INCH, 1);
}

export function inchToCm(inch: number): number {
  return round(inch * CM_PER_INCH, 2);
}

export function mlToFloz(ml: number): number {
  return round(ml / ML_PER_FLOZ_US, 1);
}

export function flozToMl(floz: number): number {
  return round(floz * ML_PER_FLOZ_US, 0);
}

export interface DisplayValue {
  value: number;
  unit: string;
}

/** Weight for display: canonical kg → kg or lb. */
export function displayWeight(weightKg: number, unitSystem: UnitSystem): DisplayValue {
  return unitSystem === "imperial"
    ? { value: kgToLb(weightKg), unit: "lb" }
    : { value: round(weightKg, 1), unit: "kg" };
}

/** Length for display: canonical cm → cm or in. */
export function displayLength(valueCm: number, unitSystem: UnitSystem): DisplayValue {
  return unitSystem === "imperial"
    ? { value: cmToInch(valueCm), unit: "in" }
    : { value: round(valueCm, 1), unit: "cm" };
}

/** Volume for display: canonical ml → ml or fl oz. */
export function displayVolume(valueMl: number, unitSystem: UnitSystem): DisplayValue {
  return unitSystem === "imperial"
    ? { value: mlToFloz(valueMl), unit: "fl oz" }
    : { value: round(valueMl, 0), unit: "ml" };
}
