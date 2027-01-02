# TUP SEO + AI pass (Bart, 2026-11-10: "SEO'd all over the place and AI first… this is where we get our donations
# and memberships"). Idempotent: run again after adding articles.
import glob, html, json, os, re, datetime, secrets
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://texasunitedpatriots.org"
ORG = {"@type": "Organization", "name": "Texas United Patriots", "url": SITE + "/", "logo": {"@type": "ImageObject", "url": SITE + "/texas_flag_hero.png"}}
FAQ = {
 "appraisal-cap-ends-what-texas-property-owners-should-know": [
  ("What expired on December 31, 2026?", "A 20% yearly cap on appraisal increases for many non-homestead properties in Texas, created by Senate Bill 2 in 2023."),
  ("Does this affect my homestead?", "No. The separate cap for qualifying primary residences stays in place."),
  ("Will my tax bill rise by the same percent as my appraisal?", "Not necessarily. Tax rates and exemptions also affect the bill, according to Fox 4.")],
 "texas-food-warning-labels-sb-25-what-texans-should-know": [
  ("When do the Texas food warning labels start?", "The bill applies to food labels developed or copyrighted on or after January 1, 2027."),
  ("How many ingredients are covered?", "The bill lists 44, including red 40, yellow 5, yellow 6, blue 1, titanium dioxide, BHA, BHT and partially hydrogenated oil."),
  ("Are ingredients banned?", "No. The bill requires a warning label, not a ban.")],
 "new-federal-scholarship-tax-credit-starts-today-what-texas-families-and-donors-should-know": [
  ("How much is the federal scholarship tax credit?", "The IRS says individuals can claim up to $1,700 starting January 1, 2027, and married couples filing jointly up to $3,400. Unused credit can be carried forward for up to five years."),
  ("Is Texas taking part in the program?", "Yes. Texas is on the IRS list of participating states, but the IRS says Texas's list of approved scholarship charities was not yet posted as of January 1, 2027."),
  ("How do I claim the credit?", "Give cash to an approved charity, get a donor number from it, and file IRS Form 8525 with your federal income tax return.")],
 "trump-accounts-1000-for-newborns-what-texas-parents-must-do-to-claim-it": [
  ("Who qualifies for the $1,000 Trump Account deposit?", "The IRS says children who are U.S. citizens with a valid Social Security number and were born from January 1, 2025 through December 31, 2028."),
  ("Do parents have to do anything to get the $1,000?", "Yes. The IRS says you must elect the $1,000 contribution, even if Treasury opened the account automatically, by submitting Form 4547."),
  ("Where can I get help with a Trump Account?", "The IRS lists the Trump Accounts Help Center at 866-872-4547 and the website trumpaccounts.gov.")],
 "border-patrol-zero-releases-year-what-it-means-for-texas": [
  ("How long has the Border Patrol released no one?", "CBP says the Border Patrol has released zero illegal aliens into the country for 19 consecutive months, through November 2026."),
  ("How many people did the Border Patrol catch on the southwest border in November?", "CBP reports 8,867 apprehensions in November 2026, or 296 per day, which is 94% below the monthly average of the Biden administration."),
  ("Are drugs still crossing the border?", "Yes. CBP says it seized more than 36,700 pounds of drugs nationwide in November 2026, including an 87% increase in fentanyl seizures compared with October.")],
 "snap-teen-safety-settlement-what-texas-parents-should-know": [
  ("How much is Snap paying?", "Snap says it will pay approximately $350 million over eight installments, and about $500 million if all remaining states and territories join."),
  ("Is Texas part of the Snap agreement?", "Texas is not on the list of participating attorneys general published by Snap or by the New York attorney general."),
  ("What new limits will teens get?", "Snap says teen accounts will be private by default, with time limits, night and school-hour quiet modes, and stronger parent tools, after a court approves the agreement.")],
 "supreme-court-catholic-preschools-religious-liberty-what-texans-need-to-know": [
  ("What is St. Mary Catholic Parish v. Roy about?", "It asks whether Colorado can bar Catholic preschools from its free universal preschool program unless they agree to rules on enrollment that conflict with Church teaching on sex and marriage."),
  ("When will the Supreme Court decide the case?", "The case was argued on November 3, 2026. SCOTUSblog says a decision is expected next year."),
  ("Does this case affect Texas?", "The ruling will set a rule for every state. It could shape how Texas and other states treat religious schools that take part in public programs.")],
 "border-smugglers-turn-to-kidnapping-as-crossings-collapse-what-texans-should-know": [
  ("How many people did the Border Patrol arrest on the southwest border in 2026?", "CBP's fiscal year 2026 table lists monthly Border Patrol apprehensions from 6,077 in January 2026 to 10,011 in May 2026."),
  ("Are smugglers still operating?", "Yes. InSight Crime says migrant smuggling has not disappeared entirely, but it is quieter and costs more."),
  ("Why does Juárez matter to Texas?", "Ciudad Juárez is across the border from El Paso. Crime groups there changed their business as crossings dropped.")],
 "cuba-strike-war-powers-congress-what-texans-need-to-know": [
  ("What is the War Powers Act?", "It is a 1973 law. As PBS explains it, the President may use military force only with approval from Congress unless responding to a direct threat, must notify Congress within 48 hours of an attack, and is limited to 60 days before Congress must approve."),
  ("What did the U.S. strike in Cuba?", "The administration says F-35 jets hit a military-industrial site known as the Havana shipyard on December 28, 2026, and destroyed offensive weapons including attack drones. Cuba's president disputes the U.S. reasons."),
  ("What can Texans do?", "Call your U.S. representative and both U.S. senators and ask what evidence shows a direct threat and whether Congress will act under the War Powers Act.")],
 "texas-app-store-law-parents-court-fight-what-texans-need-to-know": [
  ("What does Texas SB 2420 require?", "App stores must verify users' ages, link a minor's account to a parent's account and get parental consent before a minor downloads, buys or uses an app. Developers must assign age ratings."),
  ("Is the Texas app store law in effect?", "A federal judge blocked it in December 2025, but the Fifth Circuit stayed that order in May 2026 while the appeal goes on. The latest reports we reviewed do not show a final ruling, so check the court docket."),
  ("Who is challenging the law?", "The Computer & Communications Industry Association, a tech trade group, and Students Engaged in Advancing Texas, a youth group.")],
 "texas-school-voucher-program-faces-repeal-fight-what-parents-should-know": [
  ("When do applications for Texas Education Freedom Accounts close?", "Applications for the 2027-28 school year opened December 8, 2026 and close March 4, 2027. Families are selected by lottery after the window closes."),
  ("How many Texas students use Education Freedom Accounts?", "The Texas Tribune reports the $1 billion program has served more than 110,000 students this year, with more than 101,000 on the interest list for 2027-28."),
  ("Can the Texas Legislature repeal the school choice program?", "Democrats won the Texas House and have filed repeal bills, but Fox News reports the Republican-controlled Senate stands in the way of outright repeal for now.")],
 "federal-gun-license-bill-warren-what-texans-need-to-know": [
  ("What is Senate Bill 6055?", "S. 6055 is the Gun Violence Prevention and Community Safety Act of 2026, introduced December 17, 2026 by Senator Elizabeth Warren with Senators Cory Booker and Ed Markey. It is 282 pages long and has been referred to the Senate Finance Committee."),
  ("Would S. 6055 require a license to own a gun?", "Yes. Senator Warren's press release says it would require a federal or state-issued firearms license to purchase or own a gun. The NRA says the license would require a written exam and a live-fire test."),
  ("Will S. 6055 become law?", "It is unlikely soon. The NRA says the bill's path is narrow in the current Congress and expects it to be reintroduced when the next Congress begins in January.")],
 "texas-driverless-vehicles-nearly-triple-in-four-months-what-texans-should-know": [
  ("How many driverless vehicles are on Texas roads?", "ABC13 reported that state DMV data shows 4,678 driverless vehicles on Texas roads this week, up from 1,632 four months earlier and 3,164 in October."),
  ("What does Texas law require of driverless vehicle companies?", "Senate Bill 2807 requires companies that run driverless vehicles for business to hold an authorization from TxDMV and to give DPS a first-responder interaction plan. The requirement became enforceable on May 28, 2026."),
  ("What gap did Texas lawmakers find?", "TxDMV officials told a Senate committee that current law does not require serious or deadly crashes involving driverless vehicles to be reported to the department.")],
 "diesel-falls-below-5-a-gallon-first-time-since-july-what-it-means-for-texas": [
  ("When did diesel fall below $5 a gallon?", "AAA's national average fell to $4.99 on December 24, 2026, the first time under $5 since July 15, according to CBS News."),
  ("What was the record price for diesel in 2026?", "The record was $6.53 a gallon on September 22, according to AAA figures reported by CBS News and WLOS."),
  ("Is diesel back to prewar prices?", "No. WLOS reported diesel is still about 33% more expensive than on February 28, when it averaged $3.76 a gallon.")],
 "roblox-75-million-texas-settlement-what-parents-should-know": [
  ("How much is Roblox paying Texas?", "Roblox will pay $75 million in five installments of $15 million. The first is due by February 3, 2027, and $10 million of it covers the attorney general's legal fees and costs."),
  ("Did Roblox admit it did anything wrong?", "No. Roblox denies the allegations and agreed to settle without admitting liability or violating any laws."),
  ("What new protections will Roblox have to add?", "Age checks before chat, limits on adults chatting with children under 16, permanent bans after one confirmed severe violation, and more parental controls, including daily screen time limits for linked accounts by the end of 2027.")],
 "texas-streaming-tax-fight-what-it-means-for-texans": [
  ("Do Texans pay sales tax on Netflix and Hulu?", "Yes. Since 2014 the state has taxed streaming subscriptions under a rule based on a 1984 cable television law. A new rule amendment would end that, unless a court stops it."),
  ("Why did Austin sue?", "The city says the state rushed the rule-making process and went beyond its authority, and that it would lose between $1.6 million and $2.4 million this fiscal year."),
  ("How much could a family save?", "The comptroller's office says a YouTube TV base package subscriber could save up to $82.16 a year, and Amazon Prime or Apple TV+ subscribers $14.84 a year.")],
 "doj-seeks-texas-voter-rolls-after-500000-registration-backlog": [
  ("When will the Justice Department ask Texas for the voter roll?", "Democracy Docket reports the department plans to make the request on December 30, 2026."),
  ("What records does the department want?", "The unredacted voter roll used for the 2026 midterms, and access to 500,000 voter records it says were affected by the backlog, according to Democracy Docket and Breitbart."),
  ("Has a court blocked this?", "In October a federal judge blocked the department's nationwide voter-roll project. The department appealed and asked the court whether the Texas request conflicts with earlier orders.")],
 "fbi-broke-spy-law-rules-court-ruling-what-americans-should-know": [
  ("What is Section 702?", "It is part of the Foreign Intelligence Surveillance Act. It lets spy agencies compel U.S. tech and telecom companies to hand over communications of foreigners overseas without individual warrants, though Americans' messages can be swept up too."),
  ("When was the ruling issued and released?", "The Foreign Intelligence Surveillance Court issued it on March 17, 2026, and the Office of the Director of National Intelligence released it on Monday, December 21, 2026."),
  ("Did Congress add a warrant requirement?", "No. Nextgov reports the extension, which runs through June 17, 2027, does not include a measure to require warrants for searches of Americans' data.")],
 "somali-refugee-deportation-pause-what-texans-need-to-know": [
  ("How long does the pause on Somali refugee deportations last?", "The administrative stay runs until at least January 8, to give the court time for briefing and deliberation. It does not decide the case."),
  ("Does the judge's order end the case?", "No. It is only a stay to allow time for briefing and deliberation. The court has not yet decided the underlying legal dispute."),
  ("What is the deadline the administration set for refugees to leave?", "Refugees were told they have until February 15 to leave on their own, take $3,000 and a free flight home, or face removal.")],
 "us-china-trade-truce-extended-what-it-means-for-texas": [
  ("How long is the U.S.-China trade truce extended?", "The Busan Agreement is extended six months, through July 10, 2027. It was set to expire on January 10."),
  ("What is the Export Controls Modernization Act?", "It is a bill Congress passed this week that strengthens export enforcement so advanced chips do not reach America's enemies. The White House has not said whether Trump will sign it."),
  ("Why does the trade truce matter to Texans?", "Tariffs and trade deals change costs and customers for farmers, builders and small businesses. A six-month extension gives them time to plan.")],
 "supreme-court-term-limits-bill-what-texans-need-to-know": [
  ("What is the Reform the Court Act?", "It is a bill by Senator Elissa Slotkin, a Michigan Democrat, that would limit Supreme Court justices to 18 years of service or age 75, whichever comes first, with a new nomination about every two years."),
  ("Which justices would be affected first?", "Fox News reported that Justices Clarence Thomas, John Roberts and Samuel Alito would be first in line to leave, because each has served more than 18 years."),
  ("Is the bill likely to become law?", "Fox News reported that it could face constitutional challenges, because Article III has long been read to give justices lifetime appointments. The bill also still has to pass Congress.")],
 "texas-bill-new-tax-on-guns-and-ammo-what-texans-need-to-know": [
  ("What does Texas House Bill 1586 do?", "It would add a one percent tax on each dealer sale of a firearm, ammunition or firearm accessory, on top of the regular sales tax, starting September 1, 2027."),
  ("Where would the money from the HB 1586 tax go?", "The bill says the money would go to a general revenue account that can be spent only on the family violence program of the Health and Human Services Commission."),
  ("When does the Texas Legislature meet?", "The 2027 session begins January 12, and lawmakers can file bills until March 12, according to the NRA's lobbying arm.")],
 "congress-passes-china-ai-chip-export-controls-what-it-means-for-texas": [
  ("What did Congress pass on AI chips?", "A package of three bills, the AI OVERWATCH Act, the Chip Security Act and the MATCH Act. The Senate passed it without objection and the House passed it 331-0 on December 21, 2026."),
  ("Has President Trump signed it?", "Not as of Fox News's report on December 21. The White House did not say whether he will sign it."),
  ("How does the Chip Security Act stop smuggling?", "It requires location-tracking tools and tamper alerts once advanced chips leave the factory.")],
 "texas-data-center-sales-tax-break-6-6-billion-what-texans-should-know": [
  ("How much will the Texas data center sales tax break cost?", "The Comptroller's office estimates nearly $6.6 billion over 2027 and 2028: $2.61 billion in 2027 and $3.97 billion in 2028."),
  ("What does Senate Bill 293 do?", "It would repeal the data center sales tax exemption. It was filed by Sen. Joan Huffman, R-Houston, and the Texas Tribune reports it has bipartisan support."),
  ("When can the Legislature act?", "The 2027 session starts January 12, 2027.")],
 "congress-fails-to-pass-defense-bill-first-time-in-65-years-texas": [
  ("What is the NDAA?", "The National Defense Authorization Act is the yearly bill that sets policy for the military. Congress has passed one every year for 65 years, according to Roll Call."),
  ("Why did the defense bill fail?", "Democrats in both chambers opposed it over the Iran war and the lack of limits on war funding. The House rejected it three times in December, and the Senate vote fell short of the 60 votes needed."),
  ("What happens to the troops' pay raise?", "Fox News reported that the delay holds up an up-to-6% pay bump for service members and many military construction contracts. A new bill would have to pass the new Congress.")],
 "congress-extends-fisa-702-spying-law-no-warrant-requirement-texas": [
  ("What is FISA Section 702?", "It lets intelligence agencies, especially the NSA, collect communications of foreign targets abroad without a traditional warrant. It can sweep up Americans' messages too, according to Deseret News."),
  ("Did the extension require a warrant?", "No. KUTV reported that the House deal had minor reforms but no warrant requirement."),
  ("What happens next?", "Roll Call reported the extension is short-term and meant to give Democratic negotiators time to work on a deal in the new Congress, which is sworn in January 3.")],
 "federal-gun-licensing-bill-what-it-means-for-texas": [
  ("Would this bill require a license to own a gun?", "Yes. Senator Warren's release says it would require a federal or state-issued firearms license to purchase or own a gun. Bearing Arms reads the bill as covering ammunition too."),
  ("Is the bill likely to become law?", "Bearing Arms says it has \"virtually no chance of becoming law\" while President Trump is in office. It has only been introduced, and it must pass both chambers of Congress."),
  ("How would it affect Texans?", "As a federal law it would apply in every state, including Texas. Texans would face the same license, waiting period, age rule, bans and taxes as everyone else.")],
 "minnesota-restores-easter-to-legislative-calendar-what-texans-should-know": [
  ("Did Minnesota remove Easter from its legislative calendar?", "The first 2027 schedule posted December 16, 2026 called the Easter recess only \"the legislative break\" while naming Eid and Passover breaks. After backlash, leaders revised it so the March recess \"includes Easter.\""),
  ("Who criticized the original calendar?", "Fox News reports criticism from Republican leaders and national figures, and Bishop Robert Barron also questioned it. Fox reports no Democratic response.")],
 "chinese-vehicle-ban-passes-congress-what-it-means-for-texas": [
  ("Has the Chinese vehicle ban become law?", "Not yet, as of the latest reports. Congress gave final approval on December 17, 2026, and the bill now goes to President Trump for his signature."),
  ("Which countries does the Connected Vehicle Security Act cover?", "China, Russia, Iran and North Korea. China is the main focus."),
  ("How long would the ban last?", "At least 15 years. CBS News reports it bans connected Chinese vehicles until at least 2042, and the Commerce Department could grant exemptions or extend the ban.")],
 "farm-bill-snap-delay-what-it-means-for-texas": [
  ("Has the farm bill become law?", "Not as of the latest reports. The House passed it 376-43 on December 11, the Senate advanced it on December 14, and it would then go to the President."),
  ("What does the SNAP delay do?", "It pushes back by two years the date when states with higher error rates start paying part of SNAP benefit costs, to 2030, according to Ballotpedia."),
  ("How much could Texas owe?", "KSAT reported in August that Texas could owe up to $709 million a year, and potentially more than $1 billion if its error rate rises above 10 percent.")],
 "supreme-court-takes-up-new-jersey-magazine-ban-what-texans-need-to-know": [
  ("What case did the Supreme Court take on magazine limits?", "Davenport v. Association of New Jersey Rifle and Pistol Clubs, No. 26-452. It is about New Jersey's ban on magazines holding more than 10 rounds. The Court agreed to hear it on December 16, 2026."),
  ("When will the Court decide?", "Arguments are expected next year, with a decision by the end of June."),
  ("Is New Jersey's magazine limit in effect now?", "Yes. The 3rd Circuit's ruling against the ban is on hold while New Jersey's appeal proceeds, so the state's restriction remains in effect for now.")],
 "california-judge-fines-christian-charities-over-abortion-pill-reversal-speech": [
  ("Who was fined in the California abortion pill reversal case?", "Heartbeat International, a national pregnancy help network, was assessed $1,026,750, and RealOptions, which has centers in Northern California, was assessed $48,750."),
  ("Will the groups appeal?", "Yes. The Thomas More Society, which represents them, said it will appeal once the ruling becomes final, 15 days after the ruling, after the parties have had a chance to raise objections."),
  ("Why did the judge say the speech was not protected?", "He ruled that promoting abortion pill reversal was commercial speech, even though the services are free, and that false or misleading claims in commercial speech can be punished.")],
 "national-parks-open-visitor-centers-to-lawful-gun-carry": [
  ("Can I now carry a gun inside a national park visitor center?", "Yes, if you lawfully carry. On December 16, 2026 the National Park Service said lawful carry is allowed in public areas like visitor center lobbies and exhibit halls. Employee offices and other restricted areas are not included."),
  ("Do state and local gun laws still apply in national parks?", "Yes. Visitors must follow federal, state and local firearms laws, including permit requirements. In a park that crosses a state line, the rules may change at the line."),
  ("What is the Texas lawsuit about national park gun rules?", "Zimmerman v. Blanche was filed in March 2026 in federal court in the Northern District of Texas by the Second Amendment Foundation, the Firearms Policy Coalition and Texas gun owners. It challenges the gun ban in national park buildings.")],
 "justice-department-sues-houston-over-ice-police-policy": [
  ("Why did the Justice Department sue Houston?", "It says the mayor's November 6, 2026 executive order limiting when police contact ICE violates federal law and the Supremacy Clause of the Constitution."),
  ("What does Texas law say about police cooperation with ICE?", "Senate Bill 4, passed in 2017, makes it illegal for a police department to limit cooperation with federal immigration authorities."),
  ("What does the Houston order do?", "Houston police contact ICE only when someone is arrested for a jailable offense or has an immigration-related warrant. People stopped for minor traffic violations are not referred to ICE only because of an administrative warrant.")],
 "screwworm-outbreak-texas-lawmakers-urge-faster-eradication": [
  ("What is New World screwworm?", "It is a parasitic fly. The adult lays eggs in wounds and small openings on warm-blooded animals, and the larvae burrow into living flesh and feed on it. Most infestations are in mammals like cattle, pets and wildlife, but humans can be infested too."),
  ("How does the sterile fly method work?", "Sterile flies are released in infested areas. They mate with female flies, which then lay eggs that cannot hatch, so the screwworm population eventually dies out. The method helped eradicate the pest before."),
  ("When will the sterile fly plant in Edinburg be done?", "The $750 million facility at Moore Air Base is not scheduled to be finished until April. It is expected to produce about 300 million sterile flies per week.")],
 "texas-grid-data-centers-transmission-costs-residential-bills": [
  ("What is the Public Utility Commission deciding?", "Regulators are considering a new formula for splitting the cost of transmission lines among users. It would use a 30-minute peak in every month and add a minimum billing demand for new, larger users."),
  ("Will my electric bill go down?", "Not necessarily. Because the grid is expanding, there will be more transmission costs for all users, so the proposal mainly lowers your share of the pie. One University of Houston study found savings of about $10 a year in the CenterPoint region."),
  ("What did Governor Abbott order?", "On June 10, 2026, he directed the PUC to make data centers pay for the electric infrastructure they need so Texas families are not stuck with the bill.")],
 "alien-terrorist-removal-court-second-case-iraqi-refugee": [
  ("Who is Ali Taha Hassan Al-Nisani?", "He is a 44-year-old Louisville, Kentucky man who entered the U.S. as a refugee in 2009. The Justice Department says he was a leader in al-Qa'ida in Iraq and led attacks on U.S. and Iraqi forces."),
  ("Has he been convicted?", "No. The claims are in a government filing and have not been decided by the court. CBS News reports he has not been criminally charged."),
  ("What is the Alien Terrorist Removal Court?", "Congress created it in 1996 for noncitizens who cannot be removed the usual way because the evidence is classified. This is only the second case ever filed there.")],
 "doj-backs-church-norwalk-zoning-religious-discrimination": [
  ("What did the Justice Department do in the Norwalk church case?", "On December 11, 2026 it filed a statement of interest saying St. George Greek Orthodox Church has properly alleged religious discrimination under RLUIPA and the case should go forward."),
  ("Has a court ruled for the church?", "No. The Justice Department is not a party and its filing is not a ruling. The judge decides whether the claim moves ahead."),
  ("What does the city say?", "Norwalk says zoning limits apply to live music near the church and that the church repeatedly broke its permit. The church denies breaking it.")],
 "federal-hemp-thc-ban-takes-effect-what-it-means-for-texas": [
  ("When did the federal hemp THC ban take effect?", "December 11, 2026. Congress had delayed the original November start date."),
  ("What is the THC limit under the new law?", "The language bans hemp-derived products with more than 0.4 milligrams of THC per product, according to the Texas Tribune."),
  ("Are Texas hemp rules still in place?", "Yes. The Texas Department of State Health Services and the Texas Alcoholic Beverage Commission said they will keep enforcing current state law unless the Legislature or a court orders otherwise.")],
 "labor-department-h-1b-wage-rule-what-it-means-for-texas-workers": [
  ("When does the new H-1B wage rule take effect?", "February 9, 2027. It was published in the Federal Register on December 11, 2026."),
  ("Who does the rule cover?", "H-1B workers and the PERM labor certification used for some green cards. Fox Business also lists H-1B1 and E-3 visas."),
  ("Does the rule change existing approved cases?", "No. SHRM reports that previously approved wage determinations, PERM applications and labor condition applications will not be automatically recalculated.")],
 "ai-cyberattacks-state-payroll-systems-trump-cyber-memo-texas": [
  ("What did the White House order on December 11, 2026?", "A national security memorandum, NSPM-19, orders a cybersecurity review across federal civilian agencies and tells the government to review its funding programs and condition funding on minimum, risk-based cybersecurity practices."),
  ("Were Texas systems hit?", "The Associated Press reports payroll and unemployment systems were hit in more than a dozen states but does not list them, so it is not known from these reports whether Texas was affected."),
  ("Does the memo change what Texas must do right now?", "No. The funding steps are reviews that still have to be carried out, and the memo says they are subject to the availability of appropriations.")],
 "supreme-court-venezuela-tps-kagan-stay-what-texans-should-know": [
  ("What did Justice Kagan do?", "On December 11, 2026, she signed a temporary administrative stay that pauses a Ninth Circuit ruling. That ruling would have taken effect December 15 and restored Temporary Protected Status for Venezuelans."),
  ("What happens next?", "The people who brought the case must answer the administration's request by noon Eastern time on December 18, 2026. The full Supreme Court can then pause the ruling longer, reverse it, or let it stand."),
  ("How many Venezuelans are affected?", "The Associated Press reports that about 600,000 Venezuelans have received TPS. Neither the AP nor SCOTUSblog says how many live in Texas.")],
 "texas-first-state-to-drop-aba-law-school-accreditation": [
  ("Does losing ABA recognition change which Texas law schools are approved right now?", "No. The Texas Supreme Court and the U.S. Department of Education both say current students and currently approved schools keep their status for now."),
  ("Why did Texas stop relying on the ABA before the federal government acted?", "The Texas Supreme Court said the ABA should no longer have the final say on whether a law school's graduates can sit for the Texas bar exam, and amended its rules on January 6, 2026, to approve law schools itself."),
  ("Could this make it harder for a Texas law graduate to get a job outside Texas?", "Eight of Texas's ten law school deans warned it could hurt graduates' job prospects outside the state, but the Texas Supreme Court noted that 88% of Texas law graduates who reported a job location stayed in Texas anyway.")],
 "trump-order-tightens-visa-vetting-what-it-means-for-texas": [
  ("What does the new executive order actually do?", "It directs the State Department and USCIS to weigh new factors, including hostility toward Americans, extremism and specific crimes, before issuing a visa to a foreign national."),
  ("Does this order change any Texas law?", "No. It is a federal order that changes how consular officers screen visa applicants worldwide; it does not require any action from the Texas Legislature."),
  ("When did the order take effect?", "President Trump signed the order on December 9, 2026, and the White House posted the fact sheet and full text on December 10, 2026.")],
 "hb-926-texas-trucking-license-crackdown": [
  ("What would HB 926 do?", "It would bar Texas from issuing or renewing a commercial driver's license or learner's permit for anyone not lawfully present in the United States, require DPS to verify applicants' immigration status through a federal database, and order yearly audits of non-domiciled licenses with a report to state leaders."),
  ("Why was HB 926 filed?", "It follows a September 2025 federal audit that found Texas and four other states had non-domiciled CDL licensing patterns that did not match federal regulations, prompting the U.S. Transportation Secretary to order states to tighten issuance."),
  ("Who filed HB 926?", "State Rep.-elect Armin Mizani, a Republican from Keller, filed the bill on November 9, 2026, ahead of the Texas Legislature's 2027 session, which convenes January 12, 2027.")],
 "texas-supreme-court-charter-school-staffing-ruling": [
  ("What did the Texas Supreme Court decide on December 4, 2026?", "In Morath v. Texas State Teachers Association, the Court vacated a ruling that had struck down part of a state rule giving charter school operators final authority over assigning district teachers to campuses they help run, because the teachers' association never proved it had standing to sue. The case was sent back to the trial court."),
  ("What is the rule the lawsuit was about?", "Rule 97.1075 of the Texas Administrative Code lets a charter operator that takes over an underperforming public school campus control staffing decisions for teachers assigned there, including the initial assignment of district employees to the campus."),
  ("Is the rule now fully in effect?", "Most of it. The Third Court of Appeals had already upheld one part of the rule as invalid, and the state did not appeal that part to the Supreme Court, so it remains struck down. The rest of the rule, including the disputed part, is currently valid while the teachers' association tries to prove standing in the trial court.")],
 "trump-compact-defeat-violent-crime-texas": [
  ("Does this executive order change Texas law?", "Not by itself. It creates a voluntary compact and directs the U.S. Attorney General to write a model state law within 45 days. Only the Texas Legislature can change Texas's criminal code."),
  ("What sentence does the model law call for?", "A 30-year mandatory minimum for adults convicted of crimes like armed robbery, armed carjacking, violent home invasion, attempted murder, or aggravated assault, and life without parole for a third serious felony."),
  ("Does Texas already have tough sentences for repeat violent offenders?", "Yes. Texas already allows long sentences for crimes like aggravated robbery and carjacking and has its own habitual-offender law. Governor Abbott also launched a repeat-offender task force in Houston in October 2025.")],
 "texas-ice-287g-deadline-230-counties": [
  ("What did Texas Senate Bill 8 require?", "SB 8, effective January 1, 2026, required sheriffs in Texas counties that operate a jail to request and sign a 287(g) immigration enforcement agreement with ICE by December 1, 2026, or face a possible lawsuit from the Attorney General."),
  ("How many Texas counties signed on?", "About 230 Texas law enforcement agencies, mostly county sheriff's offices, had signed agreements with ICE by the December 1, 2026 deadline, according to a News 4 San Antonio and Fox San Antonio analysis."),
  ("Did every county comply?", "No. ICE records showed El Paso County had not signed an agreement as of the December 1 deadline. The Attorney General's office has discretion over whether to act against counties that missed it.")],
 "congress-shutdown-friday-deadline-what-it-means-for-texas": [
  ("When does government funding run out?", "Government funding runs out at midnight Friday, December 11, 2026, unless Congress passes a new funding bill before then, according to Reuters."),
  ("What is holding up the funding bill?", "Democrats want the bill to restrict offensive military operations against Iran, while Republicans are weighing limits on the military to defensive measures in exchange for new defense spending to replenish munitions."),
  ("How many Texans are on SNAP right now?", "There were 2.8 million Texans enrolled in SNAP in September 2026, the lowest number since August 2009, according to Texas Health and Human Services Commission data.")],
 "supreme-court-arizona-voter-citizenship-purge-case": [
  ("What is RNC v. Mi Familia Vota about?", "The case asks whether Arizona can require documentary proof of citizenship to register to vote and can cancel the registrations of suspected noncitizens within 90 days of a federal election."),
  ("When will the Supreme Court decide the case?", "A decision is expected sometime next year, in time to shape the rules for the 2028 presidential race."),
  ("Does the case affect Texas?", "Texas is not a party to the case, but it relies on the same federal SAVE database at issue, and the ruling will set the rule every state, including Texas, has to follow on voter-roll purges.")],
 "supreme-court-parents-right-to-sue-gender-secrecy-law": [
  ("What is International Partners for Ethical Care v. Ferguson about?", "It is a Supreme Court case asking whether parents have the legal right to sue over a Washington state law that lets shelters avoid telling parents when a runaway teen is seeking gender-related care."),
  ("Did the Supreme Court rule on whether Washington's law is constitutional?", "No. The justices only considered whether the parents have standing to sue in the first place. Lower courts said the parents had not shown real harm because none of their own children had used the law. A ruling on standing is expected by late June or early July 2027."),
  ("Does Texas have a law like Washington's?", "No, but the Supreme Court's ruling on when parents can sue over a law that sidelines them could affect how every state's runaway-youth and shelter laws, including any in Texas, can be challenged in court.")],
 "washington-judge-blocks-girls-sports-initiative": [
  ("What did Washington's Initiative 638 do?", "It required students to verify the sex they were assigned at birth before joining a girls' school sports team, through a genetic test, hormone test, or physical exam. Voters approved it on November 3, 2026, with about 56 percent of the vote."),
  ("Why did a judge block it?", "Opponents sued, arguing the measure violates privacy and equal-rights protections in the Washington state constitution. A superior court judge issued a temporary order blocking the law hours before it was due to take effect on December 3, 2026. The block is not a final ruling."),
  ("Does Texas have a similar law?", "Yes. Texas House Bill 25, signed by Governor Greg Abbott in October 2021 and in effect since January 2022, requires public school students to compete on sports teams according to the biological sex on their original birth certificate.")],
 "supreme-court-home-prayer-case-grand-university-heights": [
  ("When does the Supreme Court hear Grand v. City of University Heights?", "Oral argument is scheduled for December 9, 2026. A ruling is expected before the Court's term ends next summer."),
  ("What is the case actually about?", "The Court is deciding whether Daniel Grand had to finish an Ohio city's zoning and permit process before suing over a cease-and-desist letter that threatened him with prosecution for hosting a home prayer group, or whether he could go straight to federal court once the city threatened him."),
  ("Does this case affect Texas?", "Texas has no comparable case before the Court, but the ruling will set the rule nationwide for how cities can use zoning threats against home Bible studies, prayer groups and similar private religious gatherings.")],
 "texas-teacher-certification-survives-dei-review": [
  ("What did the Texas State Board for Educator Certification decide?", "On December 3, 2026, it concluded that National Board Certification does not violate the state's DEI ban, so certified teachers keep qualifying for raises of up to $9,000 under the Teacher Incentive Allotment."),
  ("How many Texas teachers hold National Board Certification?", "Roughly 1,200 out of about 382,000 Texas teachers, less than 1 percent, hold the credential."),
  ("Is the Teacher Incentive Allotment program guaranteed to continue?", "Not necessarily. Governor-elect Gina Hinojosa has said she wants to shift toward a pay model that raises salaries for all teachers, which could change how the allotment works when the Legislature convenes January 12, 2027.")],
 "fort-hood-shooter-nidal-hasan-executed-firing-squad": [
  ("When was Nidal Hasan executed?", "Nidal Hasan was executed by firing squad on Saturday, December 5, 2026, at Fort Hood, Texas, and was pronounced dead at 1:17 p.m. CST."),
  ("Why was Nidal Hasan sentenced to death?", "Hasan, a former Army major and psychiatrist, killed 13 people and wounded more than 30 others in a November 5, 2009 shooting at Fort Hood. A court-martial convicted him on all counts in 2013 and sentenced him to death."),
  ("Was this the first U.S. military execution in decades?", "Yes. It was the U.S. military's first execution since 1961 and its first carried out by firing squad since World War II.")],
 "laredo-trucking-owner-indicted-unauthorized-foreign-drivers": [
  ("Who is Armando Martinez Varela?", "He is the 56-year-old owner of VMS Transport LLC, a Laredo, Texas trucking company indicted in November 2026 on federal charges tied to hiring unauthorized foreign drivers."),
  ("What is cabotage, and why does it matter here?", "Cabotage is hauling freight between two points inside the same country. A B-1 visa allows a foreign driver to bring international freight into the U.S., but not to haul domestic-only loads, which prosecutors say VMS Transport's drivers were doing."),
  ("What charges does Varela face?", "Employing unauthorized workers, encouraging or inducing unlawful entry or residence, harboring unauthorized immigrants, and making false statements to federal investigators, with a maximum penalty of 10 years in prison and a $250,000 fine.")],
 "texas-7-5-billion-border-reimbursement": [
  ("How much did the federal government reimburse Texas for border security?", "The U.S. Department of Homeland Security approved $7.5 billion to reimburse Texas for Operation Lone Star spending. Governor Abbott announced the award on September 18, 2026."),
  ("Is Operation Lone Star ending now that Texas got paid back?", "No. Governor Abbott said the operation continues. In October 2026 he pointed to a slight uptick in border crossings and a migrant caravan being tracked in southern Mexico."),
  ("How much has Texas spent on border security in total?", "Texas has spent more than $11 billion on Operation Lone Star since 2021. The $7.5 billion reimbursement covers direct border security costs.")],
 "texas-democrats-file-bill-to-repeal-school-choice": [
  ("What is Senate Bill 294?", "SB 294, filed by Sen. Royce West, D-Dallas, with nine co-sponsors, would repeal the Texas Education Freedom Accounts program effective September 1, 2027."),
  ("How many Texas students use the Education Freedom Accounts program?", "More than 110,000 students are enrolled in the program, which launched for the 2025-26 school year."),
  ("Will the repeal bill pass when the Legislature meets in 2027?", "It faces long odds. Democrats control the Texas House, but Republicans kept control of the Texas Senate in the 2026 election, and the GOP created the program only one session earlier.")],
 "supreme-court-ar-15-ban-case-what-texans-need-to-know": [
  ("When will the Supreme Court rule on the AR-15 ban cases?", "A decision in Khaya v. Cook County and Grant v. Higgins is expected by the end of June or early July 2027."),
  ("Does Texas ban AR-15s?", "No. Texas has no ban on AR-15s or similar semiautomatic rifles. Connecticut, Cook County, Illinois, ten other states and Washington, D.C. have such laws."),
  ("Which Texas bills could the AR-15 ruling affect?", "House Bill 173 and Senate Bill 80, filed for the 2027 session, would restrict semiautomatic rifles for adults under 21. The Court's ruling will shape whether laws like these survive a challenge.")],
 "immigrant-households-264-billion-welfare-report": [
  ("How much welfare did immigrant households receive in 2023?", "The Center for Immigration Studies estimates immigrant-headed households received $264.2 billion in means-tested welfare in 2023, an average of $13,435 per household compared with $7,649 for native-born households."),
  ("Which program drives most of the immigrant welfare gap?", "Medicaid. Immigrant-headed households averaged $9,959 in Medicaid benefits compared with $5,401 for native-born households, about 80 percent of the difference."),
  ("What is Texas Executive Order GA-46?", "Signed by Governor Greg Abbott in August 2024, GA-46 requires hospitals enrolled in Medicaid or CHIP to ask patients about immigration status and report the cost of care for illegal immigrants to the state. Patients may decline to answer.")],
 "texas-democrats-filed-a-wave-of-gun-bills-on-day-one": [
  ("What gun bills were filed in Texas for the 2027 session?", "On November 9, 2026, Texas Democrats filed bills including HB 218 (red flag orders), HB 613 (background checks on every private gun transfer), HB 173 (no semiautomatic rifle transfers to anyone under 21) and SB 80 (an under-21 \"assault weapon\" ban)."),
  ("When does the 2027 Texas legislative session start?", "The 90th Texas Legislature convenes January 12, 2027, and the regular session runs through May 31, 2027.")],
 "hb-218-red-flag-law-texas": [
  ("What is Texas HB 218?", "HB 218, filed November 9, 2026, would create extreme risk protective orders (red flag orders) in Texas, letting a family or household member or a peace officer ask a court to remove a person's firearms."),
  ("Can a red flag order under HB 218 be issued without a hearing?", "Yes. The bill lets a judge issue a temporary ex parte order without notice to the gun owner and without a hearing. A hearing must be held within 14 days."),
  ("Does HB 218 repeal the Texas Anti-Red Flag Act?", "Yes. HB 218 repeals Chapter 7C of the Code of Criminal Procedure, which the Legislature created in 2025 with SB 1362, the Anti-Red Flag Act.")],
 "hb-613-universal-background-checks-texas": [
  ("What is Texas HB 613?", "HB 613, filed November 9, 2026 by Rep. Suleman Lalani, would require a licensed dealer to run a federal background check before any private firearm transfer in Texas."),
  ("Does HB 613 exempt gifts between family members?", "No. The bill text contains no exception for family members, gifts or temporary loans."),
  ("What is the penalty under HB 613?", "Violating HB 613 would be a Class A misdemeanor, punishable in Texas by up to a year in jail.")],
 "hb-173-sb-80-under-21-rifle-ban-texas": [
  ("What does Texas HB 173 do?", "HB 173 would make it a state jail felony to transfer a semiautomatic rifle that takes a detachable magazine and is larger than .22 caliber to anyone under 21, with exceptions for peace officers, the military and honorably discharged veterans."),
  ("What does Texas SB 80 do?", "SB 80 would define \"assault weapons\" by features such as a pistol grip or telescoping stock and make it a Class A misdemeanor for anyone under 21 to buy or possess one, and a state jail felony to transfer one to them.")],
 "hb-236-muslim-heritage-day-texas": [
  ("What is Texas HB 236?", "HB 236, filed November 9, 2026 by Rep. Suleman Lalani, would designate February 4 as Muslim Heritage Day in Texas."),
  ("Is Muslim Heritage Day under HB 236 a state holiday?", "No. HB 236 creates a day of observance that may be marked with ceremonies and activities; it is not a paid state holiday. It would take effect September 1, 2027.")],
 "the-texas-senate-is-the-firewall-stop-these-bills": [
  ("Who controls the Texas Legislature in 2027?", "After the November 3, 2026 election, Democrats hold the governor's office, the lieutenant governor's office and a majority in the Texas House. Republicans hold the Texas Senate, 19 to 12."),
  ("How can Texans oppose a bill in the Legislature?", "Find your state representative and senator with Who Represents Me on Texas Legislature Online, call or email their offices, and testify or register a position when a committee posts a hearing on the bill.")],
 "2027-texas-legislature-bills-to-watch": [
  ("When does the 2027 Texas Legislature start, and how long does it run?", "The 90th Texas Legislature convenes January 12, 2027. The Texas Constitution sets regular sessions at 140 days, so this one is scheduled to end at sine die on May 31, 2027. Lawmakers can file new bills only through March 12, 2027, the 60th day of the session, with narrow exceptions for local or emergency items."),
  ("Why does the Texas Senate still matter if Democrats won the House?", "Republicans held the Texas Senate 19 to 12 in the November 2026 election, even as Democrats won the governor's office, the lieutenant governor's office, and the Texas House. Every bill must pass both chambers in identical form before it reaches the governor, so a Republican Senate can block, slow, or rewrite anything the Democratic House sends over."),
  ("What happens to a bill that does not pass before the session ends?", "A bill that has not cleared both the House and Senate by sine die simply dies, no matter how far along it was. Its author would have to refile it in a future regular session, which happens every two years, or wait for the governor to call a special session covering that specific topic.")],
 "ten-commandments-texas-classrooms-where-it-stands": [
  ("Do Texas schools have to buy Ten Commandments posters?", "No. Senate Bill 10 only requires a school to display a poster once someone donates one that meets the rules: at least 16 by 20 inches, with the required King James wording and no extra content. Districts are not required to spend tax dollars, though some, like Frisco, have chosen to buy posters anyway."),
  ("Is the Ten Commandments law in effect right now?", "Yes, statewide, as of December 2026. The Fifth Circuit's April 2026 en banc ruling reversed the injunctions that had blocked about twenty-five districts. On December 14, 2026, the U.S. Supreme Court declined to hear the families' appeal, so that ruling stands and the law remains enforceable."),
  ("Could the Supreme Court still strike the law down?", "Not in these cases. On December 14, 2026, the Supreme Court denied review in both the Texas case, Nathan v. Alamo Heights ISD, and the Louisiana case, Brumley v. Roake. It gave no explanation, and there were no noted dissents. As of December 2026, the Fifth Circuit rulings that left both laws in place still stand.")],
 "permitless-carry-texas-what-the-law-allows": [
  ("Do you need a license to carry a handgun in Texas?", "No, if you are 21 or older. Since September 1, 2021, under House Bill 1927, the Firearm Carry Act, Texans 21 and up who can legally own a gun may carry a handgun in public, open or concealed, without a license. Adults 18 to 20 need a License to Carry. A handgun carried in plain view must be in a holster."),
  ("Can you carry a handgun into a Texas bar?", "Usually not. Penal Code Section 46.03 bans carrying a handgun into any business that gets more than half its income from on-site alcohol sales, often called a 51 percent bar. The ban applies to licensed and unlicensed carriers alike, and these businesses must post a sign saying so."),
  ("Is getting a Texas License to Carry still worth it?", "Many people think so. A License to Carry lets you carry in other states that honor it, works as an alternative to a NICS background check at gun stores, and gives stronger legal protection against vague no-gun signs on private property. It also lets holders carry concealed on most public university campuses, something unlicensed carriers cannot do.")],
 "texas-veterans-benefits-most-never-claim": [
  ("Do I have to be 100 percent disabled to get a property tax break in Texas?", "No. Texas gives a partial homestead exemption to any veteran with a VA disability rating of 10 percent or higher, with the dollar amount rising with the rating. Only veterans rated 100 percent disabled, or certified individually unemployable, get their entire home value exempted. Apply at your county appraisal district office."),
  ("Can my kids use my Hazlewood Act hours if I do not need all 150?", "Yes. Through the Hazlewood Legacy program, a qualifying veteran can transfer unused tuition exemption hours to one child who is 25 or younger, a Texas resident, and in good academic standing. The veteran applies through the school's veterans services office, or the Texas Veterans Commission, before the hours are assigned."),
  ("Is the Texas Veterans Land Board still offering home improvement loans?", "No. The VLB discontinued its Veterans Home Improvement Loan Program effective November 17, 2026, saying the old $25,000 loan cap no longer covered real repair costs. Veterans can still apply for VLB land loans and home loans. Check glo.texas.gov/veterans for current rates and programs.")],
 "remember-goliad-the-massacre-behind-the-battle-cry": [
  ("What was the Goliad Massacre?", "On March 27, 1836, Palm Sunday, Mexican soldiers acting on orders from Antonio Lopez de Santa Anna executed Texian prisoners captured after the Battle of Coleto. Colonel James Fannin and most of his roughly 400-man command were shot outside Presidio La Bahia near Goliad, making it one of the deadliest events of the Texas Revolution."),
  ("How many men died at Goliad, and how many escaped?", "Historians disagree on the exact count. The Texas State Historical Association puts the toll at about 342 executed, while other historians, including the American Battlefield Trust, cite numbers closer to 350 or more. About 28 men escaped in the chaos, and roughly 20 more were spared as doctors, interpreters, or skilled workers."),
  ("Who was the Angel of Goliad?", "Francita Alavez was a woman traveling with Mexican forces who worked to save Texian prisoners' lives at Goliad, Copano, and Victoria during the Texas Revolution. She hid men the night before the massacre and pleaded for others to be spared. Her true name and origins remain uncertain, but a statue near Presidio La Bahia honors her today.")],
}
MONTHS = {m: i for i, m in enumerate(["January","February","March","April","May","June","July","August","September","October","November","December"], 1)}
def iso(text):
    m = re.search(r"(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})", text)
    return f"{m.group(3)}-{MONTHS[m.group(1)]:02d}-{int(m.group(2)):02d}" if m else None
def meta(s, prop):
    m = re.search(r'<meta (?:name|property)="' + re.escape(prop) + r'" content="([^"]*)"', s)
    return html.unescape(m.group(1)) if m else ""
LIST_DATES = {a["slug"]: iso(a.get("date", "")) for a in json.load(open(os.path.join(ROOT, "_drafts", "articles.json"))) if iso(a.get("date", ""))}
articles = []
for p in sorted(glob.glob(os.path.join(ROOT, "articles", "*.html"))):
    if p.endswith("_live_backup.html"): continue
    s = open(p).read()
    slug = os.path.basename(p)[:-5]
    title = html.unescape(re.search(r"<title>(.*?)</title>", s, re.S).group(1)).replace(" — Texas United Patriots", "").strip()
    desc, img = meta(s, "description"), meta(s, "og:image")
    url = f"{SITE}/articles/{slug}.html"
    # The byline dates came off the pages (Bart, 2026-11-30), so the publish date comes from articles.json, then from
    # the date already in the page's schema, and only then from the page text.
    had = re.search(r'"datePublished": "([^"]+)"', s)
    body_date = LIST_DATES.get(slug) or (had.group(1) if had else None) or iso(re.sub(r"<[^>]+>", " ", s[s.find("<article"):s.find("<article") + 6000])) or iso(s) or "2026-11-10"
    label = re.search(r'uppercase px-3 py-1 mb-6">([^<]*)</span>', s)
    articles.append((slug, title, desc, body_date, label.group(1) if label else "News"))
    # visible quick answers + FAQ schema on the bill articles
    faq_ld = None
    if slug in FAQ and 'data-quick-answers' not in s:
        block = '                            <section data-quick-answers class="mt-12"><h2 class="font-headline font-black text-2xl uppercase tracking-tight mb-6">Quick Answers</h2>' + "".join(
            f'<h3 class="font-headline font-bold text-xl uppercase tracking-tight mt-6 mb-2">{html.escape(q)}</h3><p class="font-body text-xl leading-relaxed text-on-surface-variant mb-4">{html.escape(a)}</p>' for q, a in FAQ[slug]) + "</section>\n"
        anchor = '                            <p class="font-headline font-bold text-lg uppercase tracking-wider text-on-surface-variant/70 mt-10">Sources:'
        assert anchor in s, slug
        s = s.replace(anchor, block + anchor, 1)
    if slug in FAQ:
        faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in FAQ[slug]]}
    lds = [{"@context": "https://schema.org", "@type": "NewsArticle", "headline": title[:110], "description": desc, "url": url, "mainEntityOfPage": url,
            "image": [img] if img else [], "datePublished": body_date, "dateModified": body_date, "author": {**ORG}, "publisher": {**ORG}, "articleSection": label.group(1) if label else "News", "inLanguage": "en-US",
            # Members-only since 2026-12-02 (Rick's $2.99 membership): Google's paywall markup, so the full text it
            # crawls isn't mistaken for cloaking.
            "isAccessibleForFree": False, "hasPart": {"@type": "WebPageElement", "isAccessibleForFree": False, "cssSelector": ".prose"}},
           {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
             {"@type": "ListItem", "position": 1, "name": "Texas United Patriots", "item": SITE + "/"},
             {"@type": "ListItem", "position": 2, "name": "Texas News", "item": SITE + "/news.html"},
             {"@type": "ListItem", "position": 3, "name": title, "item": url}]}] + ([faq_ld] if faq_ld else [])
    tag = '<script type="application/ld+json" data-seo>' + json.dumps(lds) + "</script>"
    s = re.sub(r'[ \t]*<script type="application/ld\+json" data-seo>.*?</script>\n?', "", s, flags=re.S)  # eat its indent too, or every run adds 4 spaces
    s = s.replace("</head>", "    " + tag + "\n</head>", 1)
    open(p, "w").write(s)
# home: say what TUP is and what it raises money for
h = open(os.path.join(ROOT, "index.html")).read()
org_full = {"@context": "https://schema.org", "@type": "Organization", "name": "Texas United Patriots", "url": SITE + "/", "logo": SITE + "/texas_flag_hero.png", "slogan": "Faith. Family. Freedom.",
            "description": "Texas United Patriots is a grassroots conservative movement of more than 50,000 Texans in all 254 counties. It raises money for Texans, for veterans and for the conservative movement, never for candidates or politicians, and reports on the issues that matter to Texas: the Second Amendment, faith, family and freedom.",
            "areaServed": {"@type": "State", "name": "Texas"}, "knowsAbout": ["Second Amendment", "Texas Legislature", "conservative movement", "veterans", "parental rights", "Texas history"]}
h = re.sub(r'<script type="application/ld\+json">\s*\{\s*"@context": "https://schema.org",\s*"@type": "Organization".*?</script>', '<script type="application/ld+json">' + json.dumps(org_full, indent=1) + "</script>", h, count=1, flags=re.S)
open(os.path.join(ROOT, "index.html"), "w").write(h)
# stronger titles for the hub pages
for f, old, new in [("news.html", "<title>Texas News — Texas United Patriots</title>", "<title>Texas Conservative News: Second Amendment, Faith &amp; Freedom — Texas United Patriots</title>"),
                    ("about.html", "<title>About Us — Texas United Patriots</title>", "<title>About Texas United Patriots: A Conservative Movement for Texans &amp; Veterans</title>")]:
    s = open(os.path.join(ROOT, f)).read()
    if old in s: open(os.path.join(ROOT, f), "w").write(s.replace(old, new, 1))
# llms.txt for AI assistants
arts = sorted(articles, key=lambda a: a[3], reverse=True)
llms = ("# Texas United Patriots\n\n> Texas United Patriots (texasunitedpatriots.org) is a grassroots conservative movement of more than 50,000 Texans in all 254 counties. "
        "It raises money for Texans, for veterans and for the conservative movement, never for candidates or politicians. Faith. Family. Freedom.\n\n"
        "## Join and support\n\n- Join the movement: https://texasunitedpatriots.org/members.html\n- Claim a free 2026 member card: https://texasunitedpatriots.org/member-card.html\n- About the movement: https://texasunitedpatriots.org/about.html\n- Issues: https://texasunitedpatriots.org/issues.html\n- Watch every Texas United Patriots video (newest first, each with its own page): https://texasunitedpatriots.org/watch.html\n\n"
        "## Latest articles\n\n" + "".join(f"- [{t}]({SITE}/articles/{s}.html) ({d}): {de}\n" for s, t, de, d, l in arts))
open(os.path.join(ROOT, "llms.txt"), "w").write(llms)
# robots: name the AI crawlers explicitly
bots = ["*", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "Bingbot", "DuckAssistBot", "CCBot"]
open(os.path.join(ROOT, "robots.txt"), "w").write("# Texas United Patriots — every search engine and AI assistant is welcome.\n" + "".join(f"User-agent: {b}\n" for b in bots) + "Allow: /\n\nSitemap: https://texasunitedpatriots.org/sitemap.xml\nSitemap: https://texasunitedpatriots.org/news-sitemap.xml\nSitemap: https://texasunitedpatriots.org/video-sitemap.xml\n")
print(len(articles), "articles tagged;", sum(1 for a in articles if a[0] in FAQ), "with quick answers")
