export type QuantityModel = "fixed" | "cash" | "percent_of_equity";

/**
 * The subset of a forward deployment's manifest (CLAUDE.md section 16.2)
 * this package's pure functions need. Deliberately not @arf-os/db's
 * `forwardDeployments` row type -- this package has no DB dependency at
 * all, so it takes plain data and returns plain data; the caller
 * (apps/worker-forward) is responsible for mapping a real row into this
 * shape.
 */
export interface DeploymentManifest {
  strategyVersionId: string;
  symbol: string;
  timeframe: string;
  quantityModel: QuantityModel;
  quantityValue: number;
}

export type ForwardSignalEventType = "ENTRY_LONG" | "ENTRY_SHORT" | "EXIT_LONG" | "EXIT_SHORT" | "FLATTEN";

/** The fields this package needs from a validated @arf-os/contracts ForwardSignal. */
export interface IncomingSignal {
  strategyVersionId: string;
  symbol: string;
  timeframe: string;
  eventType: ForwardSignalEventType;
  price: number;
  stopPrice: number | null;
  targetPrice: number | null;
}

export interface OpenPosition {
  side: "LONG" | "SHORT";
  quantity: number;
}
