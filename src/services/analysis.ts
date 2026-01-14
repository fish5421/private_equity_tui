import { getListingById, type GetListingByIdOptions } from "./dynamodb/queries.js";

const DEFAULT_DEBT_SERVICE_RATE = 0.1;

export type ScenarioParams = {
  leverage: number;
  holdPeriodYears: number;
  exitMultipleDelta: number;
  debtServiceRate?: number;
};

export type ScenarioMetrics = {
  irr: number;
  moic: number;
  dscr: number;
  cashOnCashReturn: number;
  paybackPeriod: number;
};

export type ScenarioResult = ScenarioMetrics & {
  id: string;
};

type ScenarioListingInput = {
  askingPrice: number;
  annualProfit: number;
};

const safeDivide = (numerator: number, denominator: number): number =>
  denominator === 0 ? 0 : numerator / denominator;

export const calculateScenarioMetrics = (
  listing: ScenarioListingInput,
  params: ScenarioParams
): ScenarioMetrics => {
  const leverage = params.leverage;
  const holdPeriodYears = params.holdPeriodYears;
  const exitMultipleDelta = params.exitMultipleDelta;
  const debtServiceRate = params.debtServiceRate ?? DEFAULT_DEBT_SERVICE_RATE;

  const equity = listing.askingPrice * (1 - leverage);
  const debt = listing.askingPrice * leverage;
  const debtService = debt * debtServiceRate;
  const cashFlowToEquity = listing.annualProfit - debtService;

  const cashOnCashReturn = safeDivide(cashFlowToEquity, equity);
  const dscr = safeDivide(listing.annualProfit, debtService);
  const paybackPeriod =
    cashFlowToEquity > 0 ? safeDivide(equity, cashFlowToEquity) : 0;

  const purchaseMultiple = safeDivide(listing.askingPrice, listing.annualProfit);
  const exitMultiple = Math.max(0, purchaseMultiple + exitMultipleDelta);
  const exitPrice = listing.annualProfit * exitMultiple;
  const equityProceeds = exitPrice - debt;
  const totalCashFlow = cashFlowToEquity * holdPeriodYears;
  const totalEquityReturned = equityProceeds + totalCashFlow;
  const moic = safeDivide(totalEquityReturned, equity);
  const irr = holdPeriodYears > 0 && moic > 0 ? Math.pow(moic, 1 / holdPeriodYears) - 1 : 0;

  return {
    irr,
    moic,
    dscr,
    cashOnCashReturn,
    paybackPeriod
  };
};

export const runScenarioAnalysis = async (
  listingId: string,
  params: ScenarioParams,
  options: GetListingByIdOptions = {}
): Promise<ScenarioResult | null> => {
  const listing = await getListingById(listingId, options);
  if (!listing) {
    return null;
  }

  const metrics = calculateScenarioMetrics(
    { askingPrice: listing.askingPrice, annualProfit: listing.annualProfit },
    params
  );

  return {
    id: listing.id,
    ...metrics
  };
};
