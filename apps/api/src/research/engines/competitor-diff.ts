/**
 * 3.5.21: competitor report diffing — pure, extracted from
 * research-engines.service.ts.
 */
import {
  type CompetitorCompare,
  type CompetitorProfile,
  type CompetitorReport,
} from "@onesource/shared";

export function diffCompetitorReports(
  fromId: string,
  toId: string,
  from: CompetitorReport,
  to: CompetitorReport,
): CompetitorCompare {
  const keyOf = (name: string): string => name.trim().toLowerCase();
  const byCompany = (report: CompetitorReport): Map<string, CompetitorProfile> => {
    const map = new Map<string, CompetitorProfile>();
    for (const profile of report.profiles) {
      const key = keyOf(profile.company);
      if (!map.has(key)) map.set(key, profile);
    }
    return map;
  };
  const fromByKey = byCompany(from);
  const toByKey = byCompany(to);
  const profilesAdded: string[] = [];
  const profilesRemoved: string[] = [];
  const capabilityChanges: CompetitorCompare["capabilityChanges"] = [];
  const pricingChanges: CompetitorCompare["pricingChanges"] = [];

  for (const [key, profile] of toByKey) {
    if (!fromByKey.has(key)) profilesAdded.push(profile.company);
  }
  for (const [key, profile] of fromByKey) {
    if (!toByKey.has(key)) profilesRemoved.push(profile.company);
  }
  for (const [key, toProfile] of toByKey) {
    const fromProfile = fromByKey.get(key);
    if (!fromProfile) continue;
    const fromCaps = new Map(
      fromProfile.capabilities.map((capability) => [keyOf(capability.name), capability]),
    );
    const toCaps = new Map(
      toProfile.capabilities.map((capability) => [keyOf(capability.name), capability]),
    );
    for (const capKey of new Set([...fromCaps.keys(), ...toCaps.keys()])) {
      const fromStatus = fromCaps.get(capKey)?.status ?? null;
      const toStatus = toCaps.get(capKey)?.status ?? null;
      if (fromStatus !== toStatus) {
        capabilityChanges.push({
          company: toProfile.company,
          capability: toCaps.get(capKey)?.name ?? fromCaps.get(capKey)?.name ?? capKey,
          from: fromStatus,
          to: toStatus,
        });
      }
    }
    const fromPricing = new Map(fromProfile.pricing.map((row) => [keyOf(row.label), row]));
    const toPricing = new Map(toProfile.pricing.map((row) => [keyOf(row.label), row]));
    for (const labelKey of new Set([...fromPricing.keys(), ...toPricing.keys()])) {
      const before = fromPricing.get(labelKey);
      const after = toPricing.get(labelKey);
      const fromAmount = before?.amount ?? null;
      const toAmount = after?.amount ?? null;
      const fromCurrency = before?.currency ?? null;
      const toCurrency = after?.currency ?? null;
      if (fromAmount !== toAmount || fromCurrency !== toCurrency) {
        pricingChanges.push({
          company: toProfile.company,
          label: after?.label ?? before?.label ?? labelKey,
          fromAmount,
          toAmount,
          fromCurrency,
          toCurrency,
        });
      }
    }
  }
  return { fromId, toId, profilesAdded, profilesRemoved, capabilityChanges, pricingChanges };
}

// ---------------------------------------------------------------------------
// 3.5.11 customer validation (pure, exported for tests). Quotes must appear
// verbatim in the cited claim; observation counts and sample size are
// recomputed from the catalog; participant names survive only when a source
// author matches; small samples are flagged, never generalized.
// ---------------------------------------------------------------------------
