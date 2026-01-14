type ListingOverrides = Partial<ListingItem>;

type ListingItem = {
  PK: string;
  SK: string;
  GSI1_PK: string;
  GSI1_SK: string;
  BusinessID: string;
  Title: string;
  Type: string;
  AskingPriceValue: number;
  TotalRevenueAnnual: number;
  AnnualProfit: number;
  DateListed: string;
  DateFounded: string;
};

let listingCounter = 0;
const baseDate = new Date("2025-12-31T00:00:00Z");

export const listingFactory = (overrides: ListingOverrides = {}): ListingItem => {
  listingCounter += 1;
  const businessId = overrides.BusinessID ?? `biz-${listingCounter}`;
  const type = overrides.Type ?? "SaaS";
  const dateListed = overrides.DateListed ?? baseDate.toISOString();

  return {
    PK: overrides.PK ?? `BUSINESS#${businessId}`,
    SK: overrides.SK ?? `METADATA#${businessId}`,
    GSI1_PK: overrides.GSI1_PK ?? `TYPE#${type}`,
    GSI1_SK: overrides.GSI1_SK ?? `BUSINESS#${businessId}`,
    BusinessID: businessId,
    Title: overrides.Title ?? `Listing ${listingCounter}`,
    Type: type,
    AskingPriceValue: overrides.AskingPriceValue ?? 100000,
    TotalRevenueAnnual: overrides.TotalRevenueAnnual ?? 80000,
    AnnualProfit: overrides.AnnualProfit ?? 20000,
    DateListed: dateListed,
    DateFounded: overrides.DateFounded ?? "2019-01-01T00:00:00Z"
  };
};

export const resetListingFactory = () => {
  listingCounter = 0;
};
