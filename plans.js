// TUP membership plans: the ONE place the Stripe Payment Links live (Rick's Stripe).
// Read by members.html (plan picker) and index.html (homepage "Join Our Patriot Team" checkout).
// A blank link = not on sale yet, so that option is not shown anywhere.
window.TUP_PLANS = [
  { id: "1y", years: 1, monthly: { price: 2.99, link: "https://buy.stripe.com/aFa9AU0iCcB9eZt5kv4Rq00", trialDays: 7 }, full: { price: 29.99, link: "" } },
  { id: "2y", years: 2, monthly: { price: 2.49, link: "" }, full: { price: 49.99, link: "" } },
  { id: "3y", years: 3, best: true, monthly: { price: 1.99, link: "" }, full: { price: 59.99, link: "" } },
];
