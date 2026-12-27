import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { parseCsv, parseCsvRows, escapeCsvCell } from "../src/parser.mjs";
import {
  detectColumns,
  formatCsv,
  formatMarkdown,
  isRefunded,
  parseAmount,
  reconcileCsv,
} from "../src/reconciler.mjs";

test("parseCsvRows strips UTF-8 BOM and parses CRLF and escaped quotes", () => {
  const input = '\uFEFForder_id,note\r\nA1,"quoted, ""item"""\r\n';
  assert.deepEqual(parseCsvRows(input), [
    ["order_id", "note"],
    ["A1", 'quoted, "item"'],
  ]);
});

test("parseCsvRows throws on unterminated quoted field", () => {
  assert.throws(() => parseCsvRows('order_id,note\nA1,"broken'), /Unterminated/);
});

test("parseCsv skips trailing blank lines", () => {
  const { headers, records } = parseCsv("order_id,amount\nA1,100\n\n   ,  \n");
  assert.deepEqual(headers, ["order_id", "amount"]);
  assert.equal(records.length, 1);
  assert.equal(records[0].order_id, "A1");
});

test("escapeCsvCell quotes commas, quotes, and newlines", () => {
  assert.equal(escapeCsvCell('a,"b"'), '"a,""b"""');
  assert.equal(escapeCsvCell("plain"), "plain");
});

test("detectColumns matches Korean headers automatically", () => {
  const cols = detectColumns(["주문번호", "구매자 이메일", "결제금액", "환불여부"]);
  assert.equal(cols.orderId, "주문번호");
  assert.equal(cols.email, "구매자 이메일");
  assert.equal(cols.amount, "결제금액");
  assert.equal(cols.refund, "환불여부");
});

test("detectColumns throws when explicit override is absent", () => {
  assert.throws(() => detectColumns(["a", "b"], { orderId: "missing" }), /not found/);
});

test("parseAmount handles currency symbols and thousand separators", () => {
  assert.equal(parseAmount("₩12,500"), 12500);
  assert.equal(parseAmount("$19.99"), 19.99);
  assert.ok(Number.isNaN(parseAmount("n/a")));
});

test("isRefunded recognizes English and Korean tokens", () => {
  assert.equal(isRefunded("refunded"), true);
  assert.equal(isRefunded("환불완료"), true);
  assert.equal(isRefunded("paid"), false);
  assert.equal(isRefunded(""), false);
});

test("reconcileCsv detects exact clean match", () => {
  const p = "order_id,amount,status\nORD-1,100,paid\n";
  const o = "order_id,amount,status\nORD-1,100,paid\n";
  const report = reconcileCsv(p, o);
  assert.equal(report.summary.matchedCount, 1);
  assert.equal(report.summary.discrepancyCount, 0);
  assert.equal(report.summary.netDelta, 0);
});

test("reconcileCsv detects duplicate payment, mismatch, refund delta, and missing rows", () => {
  const p = [
    "order_id,paid_amount,refund_status",
    "ORD-1,100,paid",
    "ORD-2,200,paid",
    "ORD-2,200,paid",
    "ORD-3,150,paid",
    "ORD-4,300,refunded",
    "ORD-5,50,paid",
  ].join("\n");
  const o = [
    "order_id,order_amount,status",
    "ORD-1,100,paid",
    "ORD-2,200,paid",
    "ORD-3,180,paid",
    "ORD-4,300,paid",
    "ORD-6,90,paid",
  ].join("\n");
  const report = reconcileCsv(p, o);
  const types = new Set(report.discrepancies.map((d) => d.type));
  assert.equal(report.summary.matchedCount, 1);
  assert.ok(types.has("duplicate_payment"));
  assert.ok(types.has("amount_mismatch"));
  assert.ok(types.has("refund_mismatch"));
  assert.ok(types.has("missing_order"));
  assert.ok(types.has("missing_payment"));
  assert.equal(report.summary.netDelta, 130);
});

test("reconcileCsv detects duplicate order rows", () => {
  const p = "order_id,amount\nORD-9,500\n";
  const o = "order_id,amount\nORD-9,250\nORD-9,250\n";
  const report = reconcileCsv(p, o);
  assert.equal(report.discrepancies.length, 1);
  assert.equal(report.discrepancies[0].type, "duplicate_order");
});

test("reconcileCsv reconciles Korean CSV headers cleanly", () => {
  const p = "주문번호,결제금액,환불여부\nK-1,12000,환불\nK-2,5000,\n";
  const o = "주문번호,주문금액,환불상태\nK-1,12000,환불완료\nK-2,5000,\n";
  const report = reconcileCsv(p, o);
  assert.equal(report.summary.matchedCount, 2);
  assert.equal(report.summary.discrepancyCount, 0);
});

test("formatMarkdown and formatCsv emit structured output", () => {
  const report = reconcileCsv("order_id,amount\nA,10\n", "order_id,amount\nB,20\n");
  const md = formatMarkdown(report);
  const csv = formatCsv(report);
  assert.match(md, /missing_order/);
  assert.match(md, /missing_payment/);
  assert.match(csv, /^type,order_id,payment_amount,order_amount,delta,detail/m);
});

test("CLI outputs JSON and exits 1 with --strict on discrepancies", () => {
  let code = 0;
  let stdout = "";
  try {
    execFileSync(
      process.execPath,
      ["./bin/reconcile.mjs", "--payments", "examples/payments.csv", "--orders", "examples/orders.csv", "--format", "json", "--strict"],
      { encoding: "utf8" },
    );
  } catch (err) {
    code = err.status;
    stdout = err.stdout;
  }
  assert.equal(code, 1);
  const parsed = JSON.parse(stdout);
  assert.ok(parsed.summary.discrepancyCount >= 5);
});

test("reconcileCsv throws if required column is missing", () => {
  assert.throws(() => reconcileCsv("foo,bar\n1,2\n", "order_id,amount\n1,2\n"), /order ID column/);
});
