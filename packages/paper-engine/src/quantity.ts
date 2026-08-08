import type { QuantityModel } from "./types.js";

/**
 * `value` is the deployment's single sizing parameter (see
 * @arf-os/db's `forward_deployments.quantity_value` doc comment),
 * interpreted per model: `fixed` -> absolute unit quantity (returned
 * as-is), `cash` -> USD amount to spend (divided by price), `percent_of_equity`
 * -> fraction of current equity (0-1, multiplied by equity then divided
 * by price).
 */
export function deriveQuantity(model: QuantityModel, value: number, currentEquity: number, price: number): number {
  switch (model) {
    case "fixed":
      return value;
    case "cash":
      return value / price;
    case "percent_of_equity":
      return (value * currentEquity) / price;
  }
}
