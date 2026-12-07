// TUP membership plans: the ONE place the Stripe Payment Links live (Rick's Stripe).
// Read by members.html (plan picker) and index.html (homepage "Join Our Patriot Team" checkout).
// A blank link = not on sale yet, so that option is not shown anywhere.
// Paid-in-full links from Rick 2026-12-07 (his email): each is a Stripe subscription with 7 days free, then $29.99/yr,
// $49.99 every 2 yrs, $59.99 every 3 yrs, auto-renewing (checked on the live checkout pages).
window.TUP_PLANS = [
  { id: "1y", years: 1, monthly: { price: 2.99, link: "https://buy.stripe.com/aFa9AU0iCcB9eZt5kv4Rq00", trialDays: 7 }, full: { price: 29.99, link: "https://buy.stripe.com/28EbJ22qK9oX4kP28j4Rq01", trialDays: 7 } },
  { id: "2y", years: 2, monthly: { price: 2.49, link: "" }, full: { price: 49.99, link: "https://buy.stripe.com/eVq5kE7L41Wv6sX7sD4Rq04", trialDays: 7 } },
  { id: "3y", years: 3, best: true, monthly: { price: 1.99, link: "" }, full: { price: 59.99, link: "https://buy.stripe.com/28EbJ29TcdFd4kP14f4Rq03", trialDays: 7 } },
];
