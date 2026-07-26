#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const ROOT = path.resolve(import.meta.dirname, "..");
const reportPath = path.join(ROOT, "data", "availability-feasibility-report.json");
const reviewPath = path.join(ROOT, "data", "availability-mapping-review.json");
const databasePath = path.join(ROOT, "data", "availability.db");

if (!fs.existsSync(reportPath) || !fs.existsSync(reviewPath)) {
  throw new Error("Run npm run availability:spike before auditing mapping accuracy");
}

const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const review = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
const mappings = Array.isArray(review.mappings) ? review.mappings : [];
const db = new Database(databasePath, { readonly: true });
const getMapping = db.prepare(
  `SELECT review_status, reviewed_by, reviewed_at
   FROM subject_external_id WHERE subject_id = ? AND source = ?`,
);

const reviewed = [];
for (const candidate of mappings) {
  const source = candidate.tmdbType === "movie" ? "tmdb_movie" : "tmdb_tv";
  const row = getMapping.get(candidate.subjectId, source);
  if (!row?.reviewed_by || !["accepted", "rejected"].includes(row.review_status)) continue;
  reviewed.push({ subjectId: candidate.subjectId, source, status: row.review_status, reviewedAt: row.reviewed_at });
}
db.close();

const accepted = reviewed.filter((item) => item.status === "accepted").length;
const rejected = reviewed.length - accepted;
const requiredSample = Math.min(30, Math.max(10, mappings.length));
const accuracy = reviewed.length ? Number((accepted / reviewed.length).toFixed(4)) : null;
const enoughSamples = reviewed.length >= requiredSample;
const passed = enoughSamples && accuracy !== null && accuracy >= 0.95;
const auditedAt = new Date().toISOString();

const nextReport = {
  ...report,
  automaticAcceptanceAccuracy: accuracy,
  automaticAcceptanceReviewSample: reviewed.length,
  automaticAcceptanceAccepted: accepted,
  automaticAcceptanceRejected: rejected,
  automaticAcceptanceRequiredSample: requiredSample,
  automaticAcceptancePassed: passed,
  accuracyAuditedAt: auditedAt,
  accuracyNote: enoughSamples
    ? passed
      ? "The reviewed title-based mapping sample meets the 95% target."
      : "The reviewed title-based mapping sample is below the 95% target."
    : `Review ${requiredSample - reviewed.length} more title-based mappings before deciding feasibility.`,
};
fs.writeFileSync(reportPath, `${JSON.stringify(nextReport, null, 2)}\n`, { mode: 0o600 });

console.log(JSON.stringify({
  status: passed ? "passed" : enoughSamples ? "failed" : "pending",
  reviewed: reviewed.length,
  requiredSample,
  accepted,
  rejected,
  accuracy,
  target: 0.95,
  report: reportPath,
}, null, 2));

if (enoughSamples && !passed) process.exitCode = 1;
