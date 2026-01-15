import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { getListingById, type ListingDetail } from "../dynamodb/queries.js";
import { PipelineService, type ChecklistEntry, type ChecklistStatus } from "../pipeline.js";
import { UserPreferencesService, type SavedAnalysis } from "../dynamodb/preferences.js";
import { getLlmProvider } from "../llm/provider.js";
import type { LlmProvider } from "../llm/types.js";

export type MemoMarketInsights = {
  marketOverview: string;
  competitiveLandscape: string;
};

export type MemoDocument = {
  id: string;
  title: string;
  generatedAt: string;
  markdown: string;
};

export type MemoGenerationOptions = {
  now?: () => Date;
  llmProvider?: LlmProvider;
  listingFetcher?: (id: string) => Promise<ListingDetail | null>;
  analysisFetcher?: (id: string) => Promise<SavedAnalysis | null>;
  checklistFetcher?: (id: string) => Promise<ChecklistEntry | null>;
};

const MARKET_PROMPT_PREFIX = "Memo market and competition insights";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const formatCurrency = (value: number | undefined): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "N/A";
  }
  return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
};

const formatPercent = (value: number | undefined, digits = 1): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "N/A";
  }
  return `${(value * 100).toFixed(digits)}%`;
};

const formatMetric = (value: number | undefined): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "N/A";
  }
  return value.toFixed(2);
};

const formatBoolean = (value: boolean | undefined): string => {
  if (typeof value !== "boolean") {
    return "Unknown";
  }
  return value ? "Yes" : "No";
};

const formatNote = (value: string | null | undefined): string => {
  if (typeof value !== "string") {
    return "None";
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : "None";
};

const formatTags = (tags: string[]): string => (tags.length > 0 ? tags.join(", ") : "None");

const checklistCounts = (tasks: ChecklistEntry["tasks"]) =>
  tasks.reduce<Record<ChecklistStatus, number>>(
    (acc, task) => {
      acc[task.status] += 1;
      return acc;
    },
    {
      todo: 0,
      doing: 0,
      done: 0,
      blocked: 0
    }
  );

export const buildMemoMarketPrompt = (listing: ListingDetail): string =>
  [
    MARKET_PROMPT_PREFIX,
    `ID: ${listing.id}`,
    `Title: ${listing.title}`,
    `Type: ${listing.type}`,
    `Asking price: ${listing.askingPrice}`,
    `Annual revenue: ${listing.annualRevenue}`,
    `Annual profit: ${listing.annualProfit}`
  ].join("\n");

const parseMarketInsights = (content: string): MemoMarketInsights => {
  const trimmed = content.trim();
  const fallback: MemoMarketInsights = {
    marketOverview: trimmed || "Market overview unavailable.",
    competitiveLandscape: "Competitive landscape unavailable."
  };

  if (!trimmed) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!isRecord(parsed)) {
      return fallback;
    }
    const marketOverview =
      typeof parsed.marketOverview === "string" && parsed.marketOverview.trim()
        ? parsed.marketOverview.trim()
        : fallback.marketOverview;
    const competitiveLandscape =
      typeof parsed.competitiveLandscape === "string" && parsed.competitiveLandscape.trim()
        ? parsed.competitiveLandscape.trim()
        : fallback.competitiveLandscape;
    return { marketOverview, competitiveLandscape };
  } catch {
    return fallback;
  }
};

export const createMemoMarketInsights = async (
  listing: ListingDetail,
  llmProvider: LlmProvider
): Promise<MemoMarketInsights> => {
  const prompt = buildMemoMarketPrompt(listing);
  const response = await llmProvider.generate({ prompt });
  return parseMarketInsights(response.content);
};

const buildDealSummarySection = (listing: ListingDetail): string => {
  const description = listing.description?.trim();
  const lines = [
    "## Deal summary",
    `- Listing ID: ${listing.id}`,
    `- Type: ${listing.type}`,
    `- Location: ${listing.location ?? "Unknown"}`,
    `- Asking price: ${formatCurrency(listing.askingPrice)}`,
    `- Annual revenue: ${formatCurrency(listing.annualRevenue)}`,
    `- Annual profit: ${formatCurrency(listing.annualProfit)}`,
    `- Listed: ${listing.dateListed}`,
    `- Founded: ${listing.dateFounded}`,
    `- Verified: ${formatBoolean(listing.isVerified)}`,
    `- Recast: ${formatBoolean(listing.isRecast)}`,
    `- Shortlisted: ${formatBoolean(listing.isShortlisted)}`,
    `- Dismissed: ${formatBoolean(listing.isDismissed)}`,
    `- Tags: ${formatTags(listing.userTags)}`,
    `- Notes: ${formatNote(listing.userNotes)}`,
    ""
  ];

  if (description) {
    lines.push(description);
  } else {
    lines.push("No listing description provided.");
  }

  return lines.join("\n");
};

const buildKeyMetricsSection = (listing: ListingDetail): string =>
  [
    "## Key metrics",
    `- Cash on cash return: ${formatPercent(listing.cashOnCashReturn)}`,
    `- IRR (5yr unlevered): ${formatPercent(listing.irr5yrUnlevered)}`,
    `- MOIC: ${formatMetric(listing.moic)}x`,
    `- DSCR: ${formatMetric(listing.dscr)}x`,
    `- Days on market: ${listing.daysOnMarket}`
  ].join("\n");

const buildRisksSection = (listing: ListingDetail): string => {
  const marginRisk =
    listing.annualProfit / Math.max(listing.annualRevenue, 1) < 0.25
      ? "Margin compression risk"
      : "Margin sustainability risk";

  return [
    "## Risks & mitigations",
    `- Risk: ${marginRisk}. Mitigation: review cost structure and verify add-backs.`,
    "- Risk: Revenue concentration. Mitigation: request cohort and top customer data.",
    "- Risk: Competitive pressure. Mitigation: validate differentiation and churn drivers."
  ].join("\n");
};

const buildDiligenceSection = (checklist: ChecklistEntry | null): string => {
  if (!checklist) {
    return ["## Diligence status", "No checklist initialized."].join("\n");
  }

  const counts = checklistCounts(checklist.tasks);
  const summaryLine = `Template: ${checklist.template} | Updated: ${checklist.lastUpdated} | Done: ${counts.done}/${checklist.tasks.length} (Doing: ${counts.doing}, Blocked: ${counts.blocked}, Todo: ${counts.todo})`;
  const taskLines = checklist.tasks.map((task) => `- [${task.status}] ${task.title}`);

  return ["## Diligence status", summaryLine, "", ...taskLines].join("\n");
};

const buildScenarioSection = (analysis: SavedAnalysis | null): string => {
  if (!analysis) {
    return ["## Scenario analysis", "No saved scenario analysis found."].join("\n");
  }

  const paramsLine = `Parameters: leverage ${formatPercent(
    analysis.params.leverage
  )}, hold ${formatMetric(analysis.params.holdPeriodYears)} yrs, exit multiple delta ${formatMetric(
    analysis.params.exitMultipleDelta
  )}`;
  const resultsLine = `Results: IRR ${formatPercent(analysis.results.irr)}, MOIC ${formatMetric(
    analysis.results.moic
  )}x, DSCR ${formatMetric(analysis.results.dscr)}x, Cash on Cash ${formatPercent(
    analysis.results.cashOnCashReturn
  )}, Payback ${formatMetric(analysis.results.paybackPeriod)} yrs`;

  return ["## Scenario analysis", `Saved: ${analysis.savedAt}`, paramsLine, resultsLine].join("\n");
};

export const buildMemoMarkdown = (document: {
  listing: ListingDetail;
  analysis: SavedAnalysis | null;
  checklist: ChecklistEntry | null;
  marketInsights: MemoMarketInsights;
  generatedAt: string;
}): string => {
  const header = [
    `# Investment Memo: ${document.listing.title}`,
    `Generated: ${document.generatedAt}`
  ].join("\n");
  const marketSection = ["## Market overview", document.marketInsights.marketOverview].join("\n");
  const competitionSection = [
    "## Competitive landscape",
    document.marketInsights.competitiveLandscape
  ].join("\n");

  return [
    header,
    buildDealSummarySection(document.listing),
    marketSection,
    competitionSection,
    buildKeyMetricsSection(document.listing),
    buildRisksSection(document.listing),
    buildDiligenceSection(document.checklist),
    buildScenarioSection(document.analysis)
  ].join("\n\n");
};

export const generateMemoMarkdown = async (
  listingId: string,
  options: MemoGenerationOptions = {}
): Promise<MemoDocument | null> => {
  const now = options.now ?? (() => new Date());
  const listingFetcher =
    options.listingFetcher ?? ((id: string) => getListingById(id, { now }));
  const analysisFetcher =
    options.analysisFetcher ?? ((id: string) => new UserPreferencesService().getAnalysisResults(id));
  const checklistFetcher =
    options.checklistFetcher ?? ((id: string) => new PipelineService().getChecklist(id));

  const listing = await listingFetcher(listingId);
  if (!listing) {
    return null;
  }

  const [analysis, checklist, marketInsights] = await Promise.all([
    analysisFetcher(listingId),
    checklistFetcher(listingId),
    createMemoMarketInsights(listing, options.llmProvider ?? getLlmProvider())
  ]);

  const generatedAt = now().toISOString();
  const markdown = buildMemoMarkdown({
    listing,
    analysis,
    checklist,
    marketInsights,
    generatedAt
  });

  return {
    id: listing.id,
    title: listing.title,
    generatedAt,
    markdown
  };
};

export const resolveMemoOutputPath = (listingId: string, outPath?: string): string => {
  if (outPath) {
    return resolve(outPath);
  }
  return resolve(process.cwd(), "out", `${listingId}-memo.md`);
};

export const writeMemoFile = async (path: string, markdown: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${markdown}\n`, "utf-8");
};
