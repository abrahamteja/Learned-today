// The traffic Rootcart sees once it's big: 12,000 requests a second at peak, a quarter of them scrapers,
// half the rest photos, and one page request in five places an order that sends an email.

export const PEAK = {
  rps: 12000,
  staticShare: 0.5,
  abuseShare: 0.25,
  dbPerRequest: 1,
  readShare: 0.9,
  cacheHit: 0.8,
  jobShare: 0.2,
  jobCost: 1,
  maxLagS: 10,
  services: [
    { part: "pay", share: 0.1 },
    { part: "orders", share: 0.1 },
  ],
  sloPct: 99,
};
