// TUP sponsorship tiers (Bart, 2026-12-06: "it has to have a sponsor tier list… because we're going to charge people
// money"). The ONE place sponsor prices and Stripe Payment Links live. Read by sponsors.html (tier cards) and
// become-a-sponsor.html (sign-up form).
// Prices moved up 2026-12-07 (Rick via Bart: "start it at $99… $249… a $500 slot… $1,000 presenting partner"):
// Listing $99, Featured $249, News $500, Presenting Partner $1,000+/month. Was $49 / $99 / $249 / $1,000+.
// price: whole dollars a month (for a quote tier, the starting price shown as "From $1,000").
// link: Rick's Stripe Payment Link for that tier. Blank = the sign-up is saved and TUP emails the sponsor to pay;
// filled = after the form is saved, the sponsor goes straight to Stripe to pay.
// Links from Samantha (Stripe), 2026-12-09, each checked live: $99 / $249 / $500 billed monthly, no trial.
window.TUP_SPONSOR_TIERS = [
  {
    id: "listing", name: "Sponsor Listing", price: 99, per: "month", icon: "storefront", link: "https://buy.stripe.com/fZu4gA7L47gPg3x14f4Rq05",
    perks: ["Your business on the TUP Sponsors page", "Your logo, city and what you do", "One tap straight to your website", "Listed in your category"],
  },
  {
    id: "featured", name: "Featured Sponsor", price: 249, per: "month", icon: "star", best: true, link: "https://buy.stripe.com/4gM5kE5CW6cLbNhbIT4Rq06",
    perks: ["Everything in Sponsor Listing", "Top of the Sponsors page", "Bigger card with the Featured badge", "First in your category"],
  },
  {
    id: "news", name: "News Sponsor", price: 500, per: "month", icon: "newspaper", link: "https://buy.stripe.com/8x28wQ5CW6cL3gL4gr4Rq07",
    perks: ["Everything in Featured Sponsor", "\"Brought to you by\" your business on our daily Texas news", "Your name in front of every morning's readers"],
  },
  // Bigger companies (Bart, 2026-12-06: "for like big companies, how can we work this out?… yes add the presenting
  // partner card"). quote: true = no fixed price and no Stripe link; the form sends a quote request and TUP calls them.
  {
    id: "partner", name: "Presenting Partner", price: 1000, per: "month", icon: "handshake", quote: true, link: "",
    perks: ["Everything in News Sponsor", "Your brand presenting TUP's daily Texas news", "Ask about being the only sponsor in your category", "Sponsored stories, clearly labeled", "Custom package, 3-month minimum"],
  },
];
