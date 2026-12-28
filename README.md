# csv-order-reconciler

[![CI](https://github.com/ggumul/csv-order-reconciler/actions/workflows/ci.yml/badge.svg)](https://github.com/ggumul/csv-order-reconciler/actions/workflows/ci.yml)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-10b981)
![Node](https://img.shields.io/badge/node-%3E%3D20-38bdf8)

Zero-dependency Node.js CLI and library for comparing payment gateway exports against order sheets. Automatically recognizes English and Korean headers and flags missing, duplicated, mismatched, and refund-drifted rows.

Try the interactive browser version with no sign-in required: **[https://lab.ggumul.com/en/tools/csv-reconcile](https://lab.ggumul.com/en/tools/csv-reconcile)**

![CSV Reconciliation Flow](./assets/architecture.svg)

## Features

- RFC 4180 CSV parser (UTF-8 BOM stripping, quoted fields, escaped quotes, CRLF/LF)
- Automatic English & Korean header detection (`order_id` / `주문번호`, `paid_amount` / `결제금액`, `refund_status` / `환불여부`)
- Currency normalization (`₩12,500`, `$19.99`, commas, spaces)
- Flags `duplicate_payment`, `duplicate_order`, `missing_payment`, `missing_order`, `amount_mismatch`, and `refund_mismatch`
- Outputs Markdown, JSON, or RFC 4180 CSV, with `--strict` exit code `1` for CI/cron checks
- TypeScript type declarations included (`src/index.d.ts`)

## CLI Usage

```bash
node ./bin/reconcile.mjs --payments examples/payments.csv --orders examples/orders.csv --format markdown
```

Use `--format json` or `--format csv` for downstream automation, and add `--strict` to exit non-zero whenever discrepancies are found.

## Library Usage

```js
import { reconcileCsv, formatMarkdown } from "./src/reconciler.mjs";

const report = reconcileCsv(paymentsCsv, ordersCsv);
console.log(formatMarkdown(report));
```

## Discrepancy Types

| Type | Meaning |
| --- | --- |
| `duplicate_payment` | Multiple payment rows share the same order ID |
| `duplicate_order` | Multiple order rows share the same order ID |
| `missing_payment` | Order exists, no payment row found |
| `missing_order` | Payment exists, no order row found |
| `amount_mismatch` | Summed payment and order amounts differ |
| `refund_mismatch` | Refund/cancel state disagrees between files |

## Tests

```bash
npm test
```

## Related

- Live web tool: https://lab.ggumul.com/en/tools/csv-reconcile
- Engineering portfolio: https://ggumul.com/en/work
