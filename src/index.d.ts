export interface ColumnOverrides {
  orderId?: string;
  amount?: string;
  refund?: string;
  email?: string;
}

export interface DetectedColumns {
  orderId?: string;
  amount?: string;
  refund?: string;
  email?: string;
}

export type DiscrepancyType =
  | "duplicate_payment"
  | "duplicate_order"
  | "missing_payment"
  | "missing_order"
  | "amount_mismatch"
  | "refund_mismatch";

export interface Discrepancy {
  type: DiscrepancyType;
  orderId: string;
  paymentAmount: number | null;
  orderAmount: number | null;
  delta: number | null;
  detail: string;
}

export interface ReconciliationSummary {
  paymentRows: number;
  orderRows: number;
  invalidRows: number;
  uniqueOrderIds: number;
  matchedCount: number;
  discrepancyCount: number;
  paymentTotal: number;
  orderTotal: number;
  netDelta: number;
}

export interface ReconciliationReport {
  columns: { payments: DetectedColumns; orders: DetectedColumns };
  summary: ReconciliationSummary;
  discrepancies: Discrepancy[];
}

export function parseCsvRows(input: string): string[][];
export function parseCsv(input: string): { headers: string[]; records: Array<Record<string, string>> };
export function detectColumns(headers: string[], overrides?: ColumnOverrides): DetectedColumns;
export function parseAmount(raw: string): number;
export function isRefunded(raw?: string): boolean;
export function reconcileCsv(
  paymentsCsv: string,
  ordersCsv: string,
  options?: { paymentColumns?: ColumnOverrides; orderColumns?: ColumnOverrides },
): ReconciliationReport;
export function formatMarkdown(report: ReconciliationReport): string;
export function formatCsv(report: ReconciliationReport): string;
