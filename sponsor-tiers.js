// TUP sponsorship tiers (Bart, 2026-12-06: "it has to have a sponsor tier list… because we're going to charge people
// money"). The ONE place sponsor prices and Stripe Payment Links live. Read by sponsors.html (tier cards) and
// become-a-sponsor.html (sign-up form).
// price: whole dollars a month (for a quote tier, the starting price shown as "From $1,000").
// link: Rick's Stripe Payment Link for that tier. Blank = the sign-up is saved and TUP emails the sponsor to pay;
// filled = after the form is saved, the sponsor goes straight to Stripe to pay.
window.TUP_SPONSOR_TIERS = [
  {
    id: "listing", name: "Sponsor Listing", price: 49, per: "month", icon: "storefront", link: "",
    perks: ["Your business on the TUP Sponsors page", "Your logo, city and what you do", "One tap straight to your website", "Listed in your category"],
  },
  {
    id: "featured", name: "Featured Sponsor", price: 99, per: "month", icon: "star", best: true, link: "",
    perks: ["Everything in Sponsor Listing", "Top of the Sponsors page", "Bigger card with the Featured badge", "First in your category"],
  },
  {
    id: "news", name: "News Sponsor", price: 249, per: "month", icon: "newspaper", link: "",
    perks: ["Everything in Featured Sponsor", "\"Brought to you by\" your business on our daily Texas news", "Your name in front of every morning's readers"],
  },
  // Bigger companies (Bart, 2026-12-06: "for like big companies, how can we work this out?… yes add the presenting
  // partner card"). quote: true = no fixed price and no Stripe link; the form sends a quote request and TUP calls them.
  {
    id: "partner", name: "Presenting Partner", price: 1000, per: "month", icon: "handshake", quote: true, link: "",
    perks: ["Everything in News Sponsor", "Your brand presenting TUP's daily Texas news", "Ask about being the only sponsor in your category", "Sponsored stories, clearly labeled", "Custom package, 3-month minimum"],
  },
];
