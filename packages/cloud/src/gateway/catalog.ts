import {
  TOOL_CATALOG as CORE_TOOL_CATALOG,
  type CatalogToolEntry as CoreCatalogToolEntry,
  type ToolCategory,
} from '@content-lab/core';
import {
  formatMicroUsd,
  microsToCredits,
  TOOL_PRICING_BY_ID,
} from '../format.js';
import type {
  CloudToolCatalogPublicEntry,
  ToolTelemetrySummary,
} from '../types.js';

export interface CloudCatalogToolEntry extends CoreCatalogToolEntry {
  priceUsdMicros: number;
  credits: number;
  byokFree: boolean;
}

export const CLOUD_TOOL_CATALOG: CloudCatalogToolEntry[] =
  CORE_TOOL_CATALOG.map((entry) => {
    const pricing = TOOL_PRICING_BY_ID[entry.id] ?? {
      priceUsdMicros: 0,
      byokFree: false,
    };
    return {
      ...entry,
      priceUsdMicros: pricing.priceUsdMicros,
      credits: microsToCredits(pricing.priceUsdMicros),
      byokFree: pricing.byokFree,
    };
  });

const EMPTY_TELEMETRY: ToolTelemetrySummary = {
  totalCalls: 0,
  successCalls: 0,
  missCalls: 0,
  errorCalls: 0,
  successRatePct: 100,
  avgLatencyMs: 0,
};

export function getCloudCatalogTool(
  idOrMcpName: string,
): CloudCatalogToolEntry | null {
  const normalized = idOrMcpName.trim().toLowerCase();
  return (
    CLOUD_TOOL_CATALOG.find(
      (t) =>
        t.id.toLowerCase() === normalized ||
        t.mcpName.toLowerCase() === normalized,
    ) ?? null
  );
}

export function toPublicCloudCatalogEntry(
  entry: CloudCatalogToolEntry,
  telemetry?: ToolTelemetrySummary,
): CloudToolCatalogPublicEntry {
  return {
    id: entry.id,
    mcpName: entry.mcpName,
    name: entry.name,
    category: entry.category,
    description: entry.description,
    priceUsdMicros: entry.priceUsdMicros,
    priceDisplay: formatMicroUsd(entry.priceUsdMicros),
    credits: entry.credits,
    byokFree: entry.byokFree,
    byokProviders: entry.byokProviders,
    cacheable: entry.cacheable,
    cacheTtlSec: entry.cacheTtlSec,
    parameters: entry.parameters,
    sampleInput: entry.sampleInput,
    sampleOutput: entry.sampleOutput,
    telemetry: telemetry ?? EMPTY_TELEMETRY,
  };
}

export function listCloudCatalogTools(options?: {
  category?: ToolCategory | 'all';
  query?: string;
  telemetryMap?: Map<string, ToolTelemetrySummary>;
}): CloudToolCatalogPublicEntry[] {
  const cat = options?.category;
  const q = options?.query?.trim().toLowerCase();

  return CLOUD_TOOL_CATALOG.filter((tool) => {
    if (cat && cat !== 'all' && tool.category !== cat) return false;
    if (q) {
      const hay =
        `${tool.id} ${tool.mcpName} ${tool.name} ${tool.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).map((tool) =>
    toPublicCloudCatalogEntry(tool, options?.telemetryMap?.get(tool.id)),
  );
}
