export const ISSUE_TYPES = [
  "Low Gas",
  "Dirty Vehicle",
  "Maintenance Needed",
  "Faulty brakes",
  "Alignment issues",
  "Steering problem",
  "Tire failure",
  "Engine failure",
];

/** Any open issue of these types unlocks requestor Return for maintenance (Feature 12 FR-016). */
export const UNSAFE_ISSUE_TYPES = [...ISSUE_TYPES];
