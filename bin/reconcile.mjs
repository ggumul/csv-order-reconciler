#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { formatCsv, formatMarkdown, reconcileCsv } from "../src/reconciler.mjs";

function parseArgs(argv) {
  const args = { format: "markdown", strict: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--payments") args.payments = argv[++i];
    else if (token === "--orders") args.orders = argv[++i];
    else if (token === "--format") args.format = argv[++i];
    else if (token === "--strict") args.strict = true;
    else if (token === "--help" || token === "-h") args.help = true;
    else throw new Error(`Unknown option: ${token}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.payments || !args.orders) {
    process.stdout.write(
      "Usage: csv-reconcile --payments <file.csv> --orders <file.csv> [--format markdown|json|csv] [--strict]\n",
    );
    process.exit(args.help ? 0 : 2);
  }
  const paymentsCsv = readFileSync(args.payments, "utf8");
  const ordersCsv = readFileSync(args.orders, "utf8");
  const report = reconcileCsv(paymentsCsv, ordersCsv);

  if (args.format === "json") {
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  } else if (args.format === "csv") {
    process.stdout.write(formatCsv(report));
  } else if (args.format === "markdown") {
    process.stdout.write(formatMarkdown(report));
  } else {
    throw new Error(`Unsupported format: ${args.format}`);
  }

  if (args.strict && report.discrepancies.length > 0) {
    process.exit(1);
  }
}

main();
