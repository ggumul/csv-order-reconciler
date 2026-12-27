import { escapeCsvCell, parseCsv } from "./parser.mjs";

const HEADER_ALIASES = {
  orderId: [
    "order_id", "orderid", "order_no", "order number", "주문번호", "주문 번호", "merchant_uid", "id",
  ],
  amount: [
    "amount", "total", "price", "paid_amount", "payment_amount", "order_amount",
    "결제금액", "결제 금액", "주문금액", "주문 금액", "금액",
  ],
  refund: [
    "refund", "refunded", "refund_status", "status", "cancelled", "canceled",
    "환불", "환불여부", "환불상태", "환불 상태", "상태",
  ],
  email: ["email", "buyer_email", "customer_email", "구매자 이메일", "고객 이메일", "이메일"],
};

const REFUND_TRUE_TOKENS = new Set([
  "true", "yes", "y", "1", "refunded", "partial_refund", "cancelled", "canceled", "환불", "취소", "부분환불", "환불완료",
]);

function normalizeHeader(name) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function detectColumns(headers, overrides = {}) {
  const map = new Map(headers.map((h) => [normalizeHeader(h), h]));
  const result = {};

  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    if (overrides[key]) {
      if (!headers.includes(overrides[key])) {
        throw new Error(`Configured column "${overrides[key]}" not found in headers.`);
      }
      result[key] = overrides[key];
      continue;
    }
    const found = aliases.find((alias) => map.has(alias));
    if (found) {
      result[key] = map.get(found);
    }
  }
  return result;
}

export function parseAmount(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return NaN;
  }
  const cleaned = String(raw).replace(/[\s,₩$€£원]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : NaN;
}

export function isRefunded(raw) {
  if (!raw) return false;
  return REFUND_TRUE_TOKENS.has(String(raw).trim().toLowerCase());
}

function indexRecords(records, cols, side) {
  const byId = new Map();
  let invalidRows = 0;

  for (const [idx, rec] of records.entries()) {
    const orderId = (rec[cols.orderId] ?? "").trim();
    if (!orderId) {
      invalidRows++;
      continue;
    }
    const amount = cols.amount ? parseAmount(rec[cols.amount]) : 0;
    const refunded = cols.refund ? isRefunded(rec[cols.refund]) : false;
    const email = cols.email ? (rec[cols.email] ?? "").trim() : "";

    const entry = { row: idx + 2, side, orderId, amount, refunded, rawStatus: rec[cols.refund] ?? "", email };
    if (!byId.has(orderId)) {
      byId.set(orderId, []);
    }
    byId.get(orderId).push(entry);
  }
  return { byId, invalidRows };
}

export function reconcileCsv(paymentsCsv, ordersCsv, options = {}) {
  const payments = parseCsv(paymentsCsv);
  const orders = parseCsv(ordersCsv);

  const pCols = detectColumns(payments.headers, options.paymentColumns);
  const oCols = detectColumns(orders.headers, options.orderColumns);

  if (!pCols.orderId) throw new Error("Could not detect order ID column in payments CSV.");
  if (!oCols.orderId) throw new Error("Could not detect order ID column in orders CSV.");
  if (!pCols.amount) throw new Error("Could not detect amount column in payments CSV.");
  if (!oCols.amount) throw new Error("Could not detect amount column in orders CSV.");

  const pIndex = indexRecords(payments.records, pCols, "payment");
  const oIndex = indexRecords(orders.records, oCols, "order");

  const allIds = [...new Set([...pIndex.byId.keys(), ...oIndex.byId.keys()])].sort();
  const discrepancies = [];
  let matchedCount = 0;
  let paymentTotal = 0;
  let orderTotal = 0;

  for (const entries of pIndex.byId.values()) {
    for (const e of entries) {
      if (Number.isFinite(e.amount)) paymentTotal += e.amount;
    }
  }
  for (const entries of oIndex.byId.values()) {
    for (const e of entries) {
      if (Number.isFinite(e.amount)) orderTotal += e.amount;
    }
  }

  for (const orderId of allIds) {
    const pRows = pIndex.byId.get(orderId) ?? [];
    const oRows = oIndex.byId.get(orderId) ?? [];

    const pSum = Math.round(pRows.reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0) * 100) / 100;
    const oSum = Math.round(oRows.reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0) * 100) / 100;

    if (pRows.length > 1) {
      discrepancies.push({
        type: "duplicate_payment",
        orderId,
        paymentAmount: pSum,
        orderAmount: oRows.length ? oSum : null,
        delta: oRows.length ? Math.round((pSum - oSum) * 100) / 100 : null,
        detail: `${pRows.length} payment rows (${pRows.map((r) => `${r.amount}`).join(" + ")})`,
      });
    }
    if (oRows.length > 1) {
      discrepancies.push({
        type: "duplicate_order",
        orderId,
        paymentAmount: pRows.length ? pSum : null,
        orderAmount: oSum,
        delta: pRows.length ? Math.round((pSum - oSum) * 100) / 100 : null,
        detail: `${oRows.length} order rows (${oRows.map((r) => `${r.amount}`).join(" + ")})`,
      });
    }

    if (pRows.length === 0) {
      discrepancies.push({
        type: "missing_payment",
        orderId,
        paymentAmount: null,
        orderAmount: oSum,
        delta: -oSum,
        detail: `Present in orders (row ${oRows[0].row}) but absent from payments`,
      });
      continue;
    }
    if (oRows.length === 0) {
      discrepancies.push({
        type: "missing_order",
        orderId,
        paymentAmount: pSum,
        orderAmount: null,
        delta: pSum,
        detail: `Present in payments (row ${pRows[0].row}) but absent from orders`,
      });
      continue;
    }

    const pRefunded = pRows.some((r) => r.refunded);
    const oRefunded = oRows.some((r) => r.refunded);
    const delta = Math.round((pSum - oSum) * 100) / 100;

    if (Math.abs(delta) > 0.001) {
      discrepancies.push({
        type: "amount_mismatch",
        orderId,
        paymentAmount: pSum,
        orderAmount: oSum,
        delta,
        detail: `Payment ${pSum} vs Order ${oSum} (delta ${delta > 0 ? "+" : ""}${delta})`,
      });
    }
    if (pRefunded !== oRefunded) {
      discrepancies.push({
        type: "refund_mismatch",
        orderId,
        paymentAmount: pSum,
        orderAmount: oSum,
        delta,
        detail: `Payment refunded=${pRefunded} vs Order refunded=${oRefunded}`,
      });
    }

    if (pRows.length === 1 && oRows.length === 1 && Math.abs(delta) <= 0.001 && pRefunded === oRefunded) {
      matchedCount++;
    }
  }

  return {
    columns: { payments: pCols, orders: oCols },
    summary: {
      paymentRows: payments.records.length,
      orderRows: orders.records.length,
      invalidRows: pIndex.invalidRows + oIndex.invalidRows,
      uniqueOrderIds: allIds.length,
      matchedCount,
      discrepancyCount: discrepancies.length,
      paymentTotal: Math.round(paymentTotal * 100) / 100,
      orderTotal: Math.round(orderTotal * 100) / 100,
      netDelta: Math.round((paymentTotal - orderTotal) * 100) / 100,
    },
    discrepancies,
  };
}

export function formatMarkdown(report) {
  const s = report.summary;
  const lines = [
    "# CSV Reconciliation Report",
    "",
    `- Payment rows: ${s.paymentRows} (total: ${s.paymentTotal})`,
    `- Order rows: ${s.orderRows} (total: ${s.orderTotal})`,
    `- Net delta (payments - orders): ${s.netDelta}`,
    `- Exact matches: ${s.matchedCount} / ${s.uniqueOrderIds}`,
    `- Discrepancies: ${s.discrepancyCount}`,
    "",
  ];
  if (report.discrepancies.length === 0) {
    lines.push("All rows match cleanly.");
    return lines.join("\n") + "\n";
  }
  lines.push("| Type | Order ID | Payment | Order | Delta | Detail |");
  lines.push("| --- | --- | ---: | ---: | ---: | --- |");
  for (const d of report.discrepancies) {
    lines.push(
      `| ${d.type} | ${d.orderId} | ${d.paymentAmount ?? "-"} | ${d.orderAmount ?? "-"} | ${d.delta ?? "-"} | ${d.detail} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export function formatCsv(report) {
  const header = ["type", "order_id", "payment_amount", "order_amount", "delta", "detail"];
  const rows = [header.join(",")];
  for (const d of report.discrepancies) {
    rows.push(
      [d.type, d.orderId, d.paymentAmount ?? "", d.orderAmount ?? "", d.delta ?? "", d.detail]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return rows.join("\n") + "\n";
}
