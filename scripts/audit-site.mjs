import { access, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pages = ["index.html", "projects/index.html", "insights/index.html", "insights/engineering-philosophy.html", "insights/why-does-this-still-require-me.html", "insights/release-reports-as-operational-history.html", "insights/complexity-changes-address.html", "insights/blockchain-without-a-master-branch.html", "insights/ownership-before-escalation.html", "insights/message-bus-between-ai-agents.html", "insights/make-the-banks-deterministic.html", "insights/tests-are-the-cheapest-check.html", "experience/index.html", "resume/index.html", "contact/index.html", "newsletter/index.html", "accessibility/index.html", "projects/engineering-knowledge-system.html", "projects/photosahi.html", "projects/workflow-automation-toolkit.html", "projects/gtt-price-calculator.html", "projects/validation-platform-optical-networking.html", "projects/legacy-validation-framework-migration.html", "projects/dogbuild.html", "insights/ai-can-write-the-change-who-controls-the-release.html"];
const requirements = [
  [/<meta\s+charset=/i, "charset"], [/<meta\s+name=["']viewport["']/i, "viewport"], [/<meta\s+name=["']description["']/i, "description"],
  [/<link\s+rel=["']canonical["']/i, "canonical"], [/<meta\s+name=["']robots["']/i, "robots"], [/<meta\s+property=["']og:title["']/i, "Open Graph"],
  [/<meta\s+name=["']twitter:card["']/i, "Twitter Card"], [/<script\s+type=["']application\/ld\+json["']/i, "JSON-LD"], [/<main\b/i, "main landmark"]
];
let failures = 0;
const stylesheetVersions = new Map();
const widgetVersions = new Map();
for (const page of pages) {
  const html = await readFile(join(root, page), "utf8");
  for (const [pattern, name] of requirements) if (!pattern.test(html)) { console.error(`${page}: missing ${name}`); failures += 1; }
  if (page.startsWith("projects/") && page !== "projects/index.html") {
    for (const button of html.match(/<a\b(?=[^>]*class=["'][^"']*button[^"']*["'])(?=[^>]*target=["']_blank["'])[^>]*>[\s\S]*?<\/a>/gi) || []) {
      if (!/<span\s+aria-hidden=["']true["']>↗<\/span>/i.test(button)) { console.error(`${page}: external project buttons need a visible destination arrow`); failures += 1; }
    }
  }
  if ((html.match(/<h1\b/gi) || []).length !== 1) { console.error(`${page}: requires exactly one h1`); failures += 1; }
  if (!/class=["'][^"']*logo[^"']*["'][^>]+aria-label=["']Mantosh Kumar — Home["']/i.test(html)) { console.error(`${page}: logo must provide an explicit home affordance`); failures += 1; }
  if (!/class=["'][^"']*nav-cta[^"']*["'][^>]*>Discuss a role<\/a>/i.test(html)) { console.error(`${page}: primary navigation needs the consistent Discuss a role CTA`); failures += 1; }
  if (!/ask-mantosh-widget\.js/i.test(html)) { console.error(`${page}: missing shared Ask Mantosh launcher`); failures += 1; }
  if (/href=["']\.\.\/#systems["']/i.test(html)) { console.error(`${page}: Projects navigation must open the complete project catalog`); failures += 1; }
  if (/adapted from (?:a|the) public LinkedIn (?:post|reflection)/i.test(html)) { console.error(`${page}: LinkedIn provenance must identify Mantosh as the post author`); failures += 1; }
  if (/(?:All|Browse all|Inspect public) systems/i.test(html)) { console.error(`${page}: contains obsolete visitor-facing systems label`); failures += 1; }
  const version = /style\.css\?v=([\w-]+)/i.exec(html)?.[1];
  if (!version) { console.error(`${page}: missing versioned stylesheet`); failures += 1; }
  else stylesheetVersions.set(page, version);
  const widgetVersion = /ask-mantosh-widget\.js\?v=([\w-]+)/i.exec(html)?.[1];
  if (!widgetVersion) { console.error(`${page}: missing versioned Ask Mantosh widget`); failures += 1; }
  else widgetVersions.set(page, widgetVersion);
  const themeInitPosition = html.search(/theme-init\.js\?v=[\w-]+/i);
  const stylesheetPosition = html.search(/style\.css\?v=[\w-]+/i);
  if (themeInitPosition < 0 || stylesheetPosition < 0 || themeInitPosition > stylesheetPosition) { console.error(`${page}: early theme initialization must load before the stylesheet`); failures += 1; }
}
const notFoundHtml = await readFile(join(root, "404.html"), "utf8");
const notFoundVersion = /style\.css\?v=([\w-]+)/i.exec(notFoundHtml)?.[1];
if (!notFoundVersion) { console.error("404.html: missing versioned stylesheet"); failures += 1; }
else stylesheetVersions.set("404.html", notFoundVersion);
const notFoundWidgetVersion = /ask-mantosh-widget\.js\?v=([\w-]+)/i.exec(notFoundHtml)?.[1];
if (!notFoundWidgetVersion) { console.error("404.html: missing versioned Ask Mantosh widget"); failures += 1; }
else widgetVersions.set("404.html", notFoundWidgetVersion);
if (!/theme-init\.js\?v=[\w-]+/i.test(notFoundHtml) || notFoundHtml.search(/theme-init\.js/i) > notFoundHtml.search(/style\.css/i)) { console.error("404.html: early theme initialization must load before the stylesheet"); failures += 1; }
if (new Set(stylesheetVersions.values()).size !== 1) {
  console.error(`stylesheet cache versions differ: ${[...stylesheetVersions].map(([page, version]) => `${page}=${version}`).join(", ")}`);
  failures += 1;
}
if (new Set(widgetVersions.values()).size !== 1) {
  console.error(`Ask Mantosh widget cache versions differ: ${[...widgetVersions].map(([page, version]) => `${page}=${version}`).join(", ")}`);
  failures += 1;
}
for (const asset of ["favicon.svg", "favicon.ico", "assets/seo/social-default.jpg", "apple-touch-icon.png", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "site.webmanifest", "sitemap.xml"]) {
  try { await access(join(root, asset)); } catch { console.error(`missing required asset: ${asset}`); failures += 1; }
}
try {
  const socialImage = await stat(join(root, "assets/seo/social-default.jpg"));
  if (socialImage.size > 200_000) { console.error("social preview image must remain below 200 KB"); failures += 1; }
} catch { /* Missing asset is reported above. */ }
const newsletterHtml = await readFile(join(root, "newsletter/index.html"), "utf8");
if (!/Free to join\. Unsubscribe anytime\./.test(newsletterHtml) || /Buttondown sends the confirmation email/.test(newsletterHtml)) { console.error("newsletter: subscription reassurance must stay concise and visitor-focused"); failures += 1; }
if (!/data-buttondown-status=["']active["']/i.test(newsletterHtml)) { console.error("newsletter: missing active Buttondown status"); failures += 1; }
if (/href=["']\.\.\/insights\/["'][^>]+aria-current=["']page["']/i.test(newsletterHtml)) { console.error("newsletter: Insights navigation must not claim the separate Newsletter page as current"); failures += 1; }
if (!/action=["']https:\/\/buttondown\.com\/api\/emails\/embed-subscribe\/mantoshkumar["']/i.test(newsletterHtml)) { console.error("newsletter: missing Buttondown subscription endpoint"); failures += 1; }
if (!/<input[^>]+type=["']email["'][^>]+name=["']email["'][^>]+required/i.test(newsletterHtml)) { console.error("newsletter: email input must be named and required"); failures += 1; }
if (!/<input[^>]+type=["']hidden["'][^>]+name=["']embed["'][^>]+value=["']1["']/i.test(newsletterHtml)) { console.error("newsletter: missing Buttondown embed field"); failures += 1; }
if (/<body[\s\S]*?(?:Copy RSS link|Follow via RSS|id=["']copy-rss["']|rssFeedUrl)/i.test(newsletterHtml)) { console.error("newsletter: visible RSS controls must not distract from email subscription"); failures += 1; }
if (!/<header[^>]+resume-header[^>]*>[\s\S]*class=["'][^"']*newsletter-context-link[^"']*["'][^>]+href=["']\.\.\/insights\/["'][^>]*>Read current insights/i.test(newsletterHtml) || /<div class=["']resume-actions["']>\s*<a[^>]+href=["']\.\.\/insights\//i.test(newsletterHtml)) { console.error("newsletter: current insights need a compact contextual link instead of a standalone action row"); failures += 1; }
const stylesheet = await readFile(join(root, "assets/css/style.css"), "utf8");
if (!/\.newsletter-assurance\s*\{[^}]*padding-inline-start:\s*1rem/is.test(stylesheet) || !/\.newsletter-context-link\s*\{[^}]*margin-top:\s*\.55rem/is.test(stylesheet)) { console.error("stylesheet: newsletter reassurance and context link must keep their compact alignment"); failures += 1; }
if (!/\.page-shell\s*\{[^}]*padding:\s*clamp\(1\.75rem,\s*3vw,\s*2\.5rem\)\s+0\s+clamp\(2\.25rem,\s*3\.5vw,\s*3\.25rem\)/is.test(stylesheet) || !/@media\s*\(max-width:\s*640px\)[\s\S]*?\.page-shell\s*\{[^}]*padding-block:\s*1\.25rem\s+1\.5rem/is.test(stylesheet)) {
  console.error("stylesheet: internal page shells must retain the compact responsive rhythm");
  failures += 1;
}
if (!/\.reading-page \.resume-header\s*\{[^}]*margin-bottom:\s*clamp\(\.75rem,\s*1\.2vw,\s*1rem\)/is.test(stylesheet) || !/\.reading-page \.resume-section\s*\{[^}]*margin-top:\s*clamp\(\.6rem,\s*\.9vw,\s*\.75rem\);[^}]*padding-top:\s*clamp\(\.75rem,\s*1\.1vw,\s*\.9rem\)/is.test(stylesheet)) {
  console.error("stylesheet: long-form articles must use compact but readable section transitions");
  failures += 1;
}
if (!/\.reading-page \.resume-section > p,\s*\.reading-page \.case-study-list li\s*\{[^}]*line-height:\s*1\.68/is.test(stylesheet) || !/\.reading-page \.resume-actions\s*\{[^}]*gap:\s*\.65rem;[^}]*margin:\s*\.85rem\s+0\s+0/is.test(stylesheet)) {
  console.error("stylesheet: Insight body copy and closing actions must retain their compact reading rhythm");
  failures += 1;
}
if (!/main\.project-shell\s*\{[^}]*padding-block:\s*clamp\(1\.75rem,\s*3vw,\s*2\.5rem\)\s+clamp\(2\.25rem,\s*3\.5vw,\s*3\.25rem\)/is.test(stylesheet) || !/main\.project-shell\s*>\s*\.container\s*>\s*\.section-block\s*\{[^}]*margin-top:\s*1rem/is.test(stylesheet)) {
  console.error("stylesheet: standalone project pages must share the compact internal-page rhythm");
  failures += 1;
}
if (!/\.contact-links a\s*\{[^}]*color:\s*var\(--primary\);/is.test(stylesheet) || /\.contact-links a\s*\{[^}]*color:\s*#b8d7ff/is.test(stylesheet)) {
  console.error("stylesheet: contact profile links must use the theme-aware accent color");
  failures += 1;
}
if (!/\.navbar nav:not\(\.mobile-nav-expanded\)\s*>\s*a\s*\{[^}]*display:\s*none/is.test(stylesheet) || /(?:^|\n)\s*nav:not\(\.mobile-nav-expanded\)\s*>\s*a\s*\{[^}]*display:\s*none/im.test(stylesheet)) {
  console.error("stylesheet: mobile link hiding must be scoped to the header navigation");
  failures += 1;
}
if (stylesheet.includes("\n  nav {\n    display: flex;\n    max-width:") || stylesheet.includes("\n  nav {\n    max-width:") || stylesheet.includes("\n  nav a {")) {
  console.error("stylesheet: responsive header sizing must not constrain content navigation");
  failures += 1;
}
if (/contain-intrinsic-size:\s*auto\s+720px/i.test(stylesheet) || /\.section\s*\{[^}]*content-visibility:\s*auto/is.test(stylesheet)) {
  console.error("stylesheet: homepage sections must not reserve synthetic off-screen height");
  failures += 1;
}
const homeHtml = await readFile(join(root, "index.html"), "utf8");
if (!/<h1 aria-label=["']Turn engineering friction into reusable systems["']>\s*<span class=["']hero-title-line["'][^>]*>Turn engineering<\/span>\s*<span class=["']hero-title-line["'][^>]*>friction<\/span>\s*<span class=["']hero-title-line["'][^>]*>into reusable systems<\/span>\s*<\/h1>/i.test(homeHtml)) { console.error("homepage: hero title must preserve its intentional three-line rhythm"); failures += 1; }
if (!/\.hero-title-line\s*\{[^}]*display:\s*block;[^}]*white-space:\s*nowrap/is.test(stylesheet)) { console.error("stylesheet: hero title lines must remain explicit and unbroken"); failures += 1; }
if (!/\.hero\s*\{[^}]*padding:\s*clamp\(3rem,\s*4\.5vw,\s*4rem\)\s+0\s+clamp\(\.75rem,\s*1\.5vw,\s*1\.25rem\)/is.test(stylesheet) || !/@media\s*\(max-width:\s*640px\)[\s\S]*?\.hero\s*\{[^}]*padding:\s*2rem\s+0\s+\.75rem/is.test(stylesheet)) { console.error("stylesheet: homepage hero must preserve the compact top rhythm across desktop and mobile"); failures += 1; }
if (!/\.hero::after\s*\{[^}]*pointer-events:\s*none;[^}]*animation:\s*hero-orb-breathe\s+11s/is.test(stylesheet) || !/@keyframes\s+hero-orb-breathe\s*\{[\s\S]*?opacity:[\s\S]*?transform:/is.test(stylesheet)) { console.error("stylesheet: hero orb needs a slow, non-interactive transform-and-opacity evolution"); failures += 1; }
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.hero::after\s*\{[^}]*animation:\s*none\s*!important/is.test(stylesheet) || !/html\[data-theme=["']contrast["']\]\s+\.hero::after\s*\{[^}]*display:\s*none/is.test(stylesheet)) { console.error("stylesheet: hero orb needs a static reduced-motion treatment and must be suppressed in contrast mode"); failures += 1; }
const compactMarkup = (html) => html.replace(/>\s+</g, "><").trim();
const approvedHeroFacts = "<div class=\"hero-meta\"><div><strong>Staff Software Engineer at Nokia</strong><span>Toronto</span></div><div><strong>Canadian citizen</strong><span>Work authorization: Canada • United States • India</span></div><div><strong>Actively targeting Dubai/Abu Dhabi</strong><span>Staff/Principal Backend, Platform, or AI Infrastructure roles • Available to relocate to the UAE</span></div></div>";
const approvedRegionalTimeline = "<div class=\"timeline\"><a class=\"timeline-block timeline-link-card\" href=\"experience/#india\"><h3>India</h3><p>Aricent → Cisco</p></a><a class=\"timeline-block timeline-link-card\" href=\"experience/#germany\"><h3>Germany</h3><p>Intel → Siemens → KI Labs</p></a><a class=\"timeline-block timeline-link-card\" href=\"experience/#canada\"><h3>Canada</h3><p>Nokia</p></a></div>";
const regionalExperience = /<section id="experience" class="section alt-section">([\s\S]*?)<\/section>/.exec(homeHtml)?.[1] || "";
if (!compactMarkup(homeHtml).includes(approvedHeroFacts) || (homeHtml.match(/class="hero-meta"/g) || []).length !== 1 || !compactMarkup(regionalExperience).includes(approvedRegionalTimeline) || (regionalExperience.match(/class="timeline"/g) || []).length !== 1) {
  console.error("homepage: three approved hero facts and ordered India/Germany/Canada chronology must remain intact");
  failures += 1;
}
if (/Infinera|acquisition/i.test(homeHtml)) { console.error("homepage: obsolete employer-transition story must stay removed"); failures += 1; }
if (!/<strong>Staff Software Engineer at Nokia<\/strong>\s*<span>Toronto<\/span>/.test(homeHtml)) { console.error("homepage: concise role and Toronto location signal is missing"); failures += 1; }
if (!/<strong>Canadian citizen<\/strong>\s*<span>Work authorization: Canada • United States • India<\/span>/.test(homeHtml)) { console.error("homepage: citizenship or work authorization signal is missing"); failures += 1; }
if (/14\+ years • Toronto, Canada • Canadian citizen/.test(homeHtml)) { console.error("homepage: identity summary must stay concise"); failures += 1; }
if (!/STAFF \/ PRINCIPAL ENGINEERING • PLATFORM &amp; AUTOMATION/.test(homeHtml)) { console.error("homepage: location-neutral Staff/Principal positioning is missing"); failures += 1; }
for (const region of ["india", "germany", "canada"]) {
  if (!new RegExp(`href=["']experience/#${region}["']`, "i").test(homeHtml)) { console.error(`homepage: ${region} experience card must link to its regional detail`); failures += 1; }
}
if (/View (?:India|Germany|Canada) experience/i.test(homeHtml)) { console.error("homepage: regional cards must not repeat verbose link labels"); failures += 1; }
if (/<span>Experience\s*<span[^>]*>→<\/span><\/span>/i.test(homeHtml)) { console.error("homepage: regional cards must not repeat a redundant Experience tag"); failures += 1; }
if (/class=["'][^"']*section-link[^"']*["'][^>]*>\s*View Experience/i.test(homeHtml)) { console.error("homepage: redundant View Experience link must stay removed"); failures += 1; }
if (!/href=["']projects\/["'][^>]*>View all projects/i.test(homeHtml)) { console.error("homepage: selected projects need a scalable route to the complete portfolio"); failures += 1; }
if (!/class=["']value-strip["']/i.test(homeHtml)) { console.error("homepage: staff impact summary strip is missing"); failures += 1; }
if (!/6 documented projects across platforms, automation, and applied engineering/.test(homeHtml)) { console.error("homepage: project evidence line is stale"); failures += 1; }
if (!/<div class=["']hero-buttons["']>[\s\S]*href=["']#systems["'][^>]*>See projects[\s\S]*href=["']experience\/["'][^>]*>View experience[\s\S]*href=["']contact\/["'][^>]*>Discuss a role[\s\S]*<\/div>/i.test(homeHtml)) { console.error("homepage: recruiter actions must lead to projects, experience, and role discussion"); failures += 1; }
if (/<div class=["']hero-buttons["']>[\s\S]*View résumé PDF[\s\S]*<\/div>/i.test(homeHtml)) { console.error("homepage: résumé PDF must not displace the Experience path in the primary recruiter actions"); failures += 1; }
const homeProjectPosition = homeHtml.indexOf('id="systems"');
const homeExperiencePosition = homeHtml.indexOf('id="experience"');
const homeInsightsPosition = homeHtml.indexOf('id="insights"');
if (!(homeProjectPosition >= 0 && homeExperiencePosition > homeProjectPosition && homeInsightsPosition > homeExperiencePosition)) { console.error("homepage: content must flow from projects to experience to supporting insights"); failures += 1; }
if (!/<div class=["']hero-buttons["']>[\s\S]*>Discuss a role[\s\S]*<\/div>\s*<nav class=["']hero-discovery["'][^>]*>[\s\S]*href=["']insights\/["'][^>]*>Read insights[\s\S]*href=["']newsletter\/["'][^>]*>Join the newsletter[\s\S]*<\/nav>/i.test(homeHtml)) { console.error("homepage: insights and newsletter need a visible secondary discovery row after recruiter actions"); failures += 1; }
if (!/\.hero-content\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*900px/is.test(stylesheet)) { console.error("stylesheet: homepage hero content must use the available responsive width"); failures += 1; }
if (!/\.hero-discovery\s*\{[^}]*display:\s*flex;[^}]*margin-bottom:/is.test(stylesheet)) { console.error("stylesheet: homepage discovery links need a compact horizontal treatment"); failures += 1; }
if (!/#home\s*>\s*\.section\s*\{[^}]*padding-block:\s*clamp\(\.875rem,\s*1\.8vw,\s*1\.5rem\)/is.test(stylesheet) || !/@media\s*\(max-width:\s*640px\)[\s\S]*?#home\s*>\s*\.section\s*\{[^}]*padding-block:\s*\.75rem/is.test(stylesheet)) { console.error("stylesheet: homepage section transitions must remain compact across desktop and mobile"); failures += 1; }
if (!/@media\s*\(max-width:\s*640px\)[\s\S]*?\.hero-discovery\s*\{[^}]*width:\s*100%;[^}]*flex-wrap:\s*wrap;[^}]*margin-bottom:\s*1\.25rem/is.test(stylesheet) || !/@media\s*\(max-width:\s*640px\)[\s\S]*?\.hero-discovery\s*>\s*span\s*\{[^}]*display:\s*none/is.test(stylesheet)) { console.error("stylesheet: mobile discovery links must allow wrapping while retaining compact spacing"); failures += 1; }
if (!/class=["'][^"']*insight-discovery-actions[^"']*["'][^>]*>[\s\S]*href=["']insights\/["'][^>]*>View all insights[\s\S]*href=["']newsletter\/["'][^>]*>Join newsletter/i.test(homeHtml)) { console.error("homepage: closing insight actions need concise, visible labels"); failures += 1; }
if (!/@media\s*\(max-width:\s*640px\)[\s\S]*?#home \.insight-discovery-actions\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*\.65rem/is.test(stylesheet) || !/@media\s*\(max-width:\s*640px\)[\s\S]*?#home \.insight-discovery-actions \.section-link\s*\{[^}]*min-height:\s*44px/is.test(stylesheet)) { console.error("stylesheet: closing insight actions must remain one accessible mobile row"); failures += 1; }
if (!/@media\s*\(min-width:\s*641px\)\s*and\s*\(max-width:\s*939px\)[\s\S]*?#home #systems \.cards > \.project-card:last-child:nth-child\(odd\),[\s\S]*?#home #insights \.cards > \.insight-card:last-child:nth-child\(odd\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/is.test(stylesheet)) { console.error("stylesheet: odd homepage project and insight cards must fill the intermediate two-column row"); failures += 1; }
const projectsHtml = await readFile(join(root, "projects/index.html"), "utf8");
const knowledgeSystemHtml = await readFile(join(root, "projects/engineering-knowledge-system.html"), "utf8");
const gttHtml = await readFile(join(root, "projects/gtt-price-calculator.html"), "utf8");
const validationPlatformHtml = await readFile(join(root, "projects/validation-platform-optical-networking.html"), "utf8");
const migrationHtml = await readFile(join(root, "projects/legacy-validation-framework-migration.html"), "utf8");
const workflowToolkitHtml = await readFile(join(root, "projects/workflow-automation-toolkit.html"), "utf8");
const validationPlatformKnowledge = await readFile(join(root, "knowledge/projects/validation-platform-optical-networking.md"), "utf8");
if (!/<figure class=["']project-architecture["'][^>]*aria-labelledby=["']knowledge-architecture-caption["']/i.test(knowledgeSystemHtml) || !/<figcaption id=["']knowledge-architecture-caption["']/i.test(knowledgeSystemHtml)) { console.error("knowledge system: architecture must use an accessible figure and caption"); failures += 1; }
if ((knowledgeSystemHtml.match(/class=["']architecture-lane["']/gi) || []).length !== 2 || (knowledgeSystemHtml.match(/<ol class=["']architecture-steps["']/gi) || []).length !== 2 || (knowledgeSystemHtml.match(/<li><small>[^<]+<\/small><strong>[^<]+<\/strong><span>[^<]+<\/span><\/li>/gi) || []).length !== 10) { console.error("knowledge system: architecture must present two controlled five-step paths"); failures += 1; }
if ((knowledgeSystemHtml.match(/class=["']architecture-boundaries["']/gi) || []).length !== 1 || !/Public browser[\s\S]*GitHub control plane[\s\S]*Cloudflare runtime/i.test(knowledgeSystemHtml) || !/class=["']architecture-guardrail["'][\s\S]*No browser secret[\s\S]*No answer from model memory/i.test(knowledgeSystemHtml)) { console.error("knowledge system: architecture must make its trust and evidence boundaries explicit"); failures += 1; }
if (!/\.architecture-steps\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/is.test(stylesheet) || !/@media\s*\(max-width:\s*760px\)[\s\S]*?\.architecture-steps\s*\{[^}]*grid-template-columns:\s*1fr/is.test(stylesheet) || !/@media\s*\(max-width:\s*760px\)[\s\S]*?\.architecture-steps li\s*\{[^}]*grid-template-columns:\s*4rem\s+minmax\(0,\s*1fr\)/is.test(stylesheet)) { console.error("stylesheet: project architecture must remain readable across desktop and mobile"); failures += 1; }
if (!/<h1>Systems and tools I’ve built<\/h1>/.test(projectsHtml)) { console.error("projects: page title must describe the work plainly"); failures += 1; }
if (!/<div class=["']inline-cta["']>[\s\S]*<strong>Evaluating fit\?<\/strong>[\s\S]*href=["']\.\.\/experience\/["'][^>]*>View experience[\s\S]*href=["']\.\.\/contact\/["'][^>]*>Discuss a role or project/i.test(projectsHtml)) { console.error("projects: evaluating-fit CTA must offer Experience and contact without losing its current prompt"); failures += 1; }
for (const [page, html, expectedCards] of [["index.html", homeHtml, 3], ["projects/index.html", projectsHtml, 7]]) {
  const projectCards = [...html.matchAll(/<article\b[^>]*class=["'][^"']*project-card[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)];
  if (projectCards.length !== expectedCards) { console.error(`${page}: expected ${expectedCards} fully clickable project cards, found ${projectCards.length}`); failures += 1; }
  for (const card of projectCards) {
    const detailLinks = card[1].match(/<a\b(?=[^>]*class=["'][^"']*project-detail-link[^"']*["'])(?=[^>]*href=["'](?!#)[^"']+["'])[^>]*>/gi) || [];
    if (detailLinks.length !== 1) { console.error(`${page}: every project card needs exactly one stretched detail-page link`); failures += 1; }
  }
}
for (const [name, html, captionId, boundaryLabel, expectedSteps, requiredBoundary] of [
  ["GTT calculator", gttHtml, "gtt-architecture-caption", "GTT calculator boundaries", 5, /Broker remains separate[\s\S]*No credentials, live prices, account access, or trade execution/i],
  ["validation platform", validationPlatformHtml, "validation-architecture-caption", "Validation platform boundaries", 5, /Accountable judgment[\s\S]*Root cause, build health, and release risk remain engineering decisions/i],
  ["legacy validation migration", migrationHtml, "migration-architecture-caption", "Legacy validation migration boundaries", 5, /Migration control[\s\S]*Ownership, dependencies, and changes stay synchronized/i],
  ["workflow toolkit", workflowToolkitHtml, "toolkit-architecture-caption", "Workflow Automation Toolkit boundaries", 5, /Local source files[\s\S]*Task-specific commands[\s\S]*Shared utility package/i],
]) {
  if (!new RegExp(`<figure class=["']project-architecture["'][^>]*aria-labelledby=["']${captionId}["']`, "i").test(html) || !new RegExp(`<figcaption id=["']${captionId}["']`, "i").test(html)) { console.error(`${name}: architecture must use an accessible figure and caption`); failures += 1; }
  if (!new RegExp(`<ul class=["']architecture-boundaries["'][^>]*aria-label=["']${boundaryLabel}["']`, "i").test(html) || !requiredBoundary.test(html)) { console.error(`${name}: architecture must state its system boundary plainly`); failures += 1; }
  if ((html.match(/<ol class=["']architecture-steps["']/gi) || []).length !== 1 || (html.match(/<li><small>/gi) || []).length !== expectedSteps) { console.error(`${name}: architecture must present one accessible five-step path`); failures += 1; }
  if (!/class=["']architecture-guardrail["']/.test(html)) { console.error(`${name}: architecture must retain its evidence or execution guardrail`); failures += 1; }
}
const validationPlatformPublicContent = `${validationPlatformHtml}\n${validationPlatformKnowledge}`;
if (/\bLLM\b|semi-annual|annual executive|weekly release-health|program leadership|pass, fail, unexecuted/i.test(validationPlatformPublicContent)) { console.error("validation platform: public case study exposes unsupported or internal specifics"); failures += 1; }
if (!/No improvement percentage, employer scale, adoption claim, or customer outcome is asserted/.test(validationPlatformHtml)) { console.error("validation platform: evidence boundary is missing"); failures += 1; }
if (!/\.project-detail-link::after\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/is.test(stylesheet)) { console.error("stylesheet: project detail links must cover their complete card"); failures += 1; }
if (!/\.project-card \.card-links a:not\(\.project-detail-link\)\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/is.test(stylesheet)) { console.error("stylesheet: project secondary actions must remain independently clickable"); failures += 1; }
for (const [selector, lines] of [["\\.card-kicker", 2], ["h3", 2], ["> p:not\\(\\.card-kicker\\)", 3]]) {
  const clampPattern = new RegExp(`#systems \\.project-card ${selector}\\s*\\{[^}]*-webkit-line-clamp:\\s*${lines}`, "is");
  if (!clampPattern.test(stylesheet)) { console.error(`homepage: project ${selector} must be clamped to ${lines} lines`); failures += 1; }
}
if (!/#systems \.project-card \.tech\s*\{[^}]*flex-wrap:\s*nowrap/is.test(stylesheet) || !/#systems \.project-card \.tech span\s*\{[^}]*font-size:\s*\.68rem;[^}]*white-space:\s*nowrap/is.test(stylesheet)) {
  console.error("homepage: project technology tags must share one compact, single-line treatment");
  failures += 1;
}
const approvedProjectActions = [
  {
    "title": "DogBuild",
    "links": "<div class=\"card-links\"><a href=\"https://github.com/mantoshkumar1/dogbuild\" target=\"_blank\" rel=\"noreferrer\">Explore on GitHub ↗</a><a class=\"project-detail-link\" href=\"projects/dogbuild.html\">See the system →</a></div>"
  },
  {
    "title": "Evidence-First Engineering Knowledge System",
    "links": "<div class=\"card-links\"><a href=\"#ask-mantosh\">Try the live system →</a><a class=\"project-detail-link\" href=\"projects/engineering-knowledge-system.html\">See architecture and controls →</a></div>"
  },
  {
    "title": "PhotoSahi",
    "links": "<div class=\"card-links\"><a href=\"https://mantoshkumar1.github.io/photosahi/\" target=\"_blank\" rel=\"noreferrer\">Try the live product ↗</a><a class=\"project-detail-link\" href=\"projects/photosahi.html\">See architecture and trade-offs →</a></div>"
  }
];
const selectedProjectCards = [...homeHtml.matchAll(/<article\b[^>]*class=["'][^"']*project-card[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)];
if (selectedProjectCards.length !== approvedProjectActions.length) {
  console.error("homepage: selected projects must remain DogBuild, Evidence-First, then PhotoSahi");
  failures += 1;
}
for (const [cardIndex, card] of selectedProjectCards.entries()) {
  const content = card[1];
  const expected = approvedProjectActions[cardIndex];
  const title = /<h3>([^<]+)<\/h3>/.exec(content)?.[1];
  const actionGroups = [...content.matchAll(/<div class="card-links">([\s\S]*?)<\/div>/g)];
  if (!expected || title !== expected.title || actionGroups.length !== 1 || compactMarkup(actionGroups[0]?.[0] || "") !== expected.links || (content.match(/<a\b/gi) || []).length !== 2) {
    console.error("homepage: selected project destinations, labels, and action order must match approved copy");
    failures += 1;
  }
  const liveAction = content.search(/>Try (?:the )?live (?:system|product)/i);
  const caseStudyAction = content.search(/>See (?:architecture|decisions)/i);
  const sourceAction = content.search(/>Inspect the source/i);
  if (title === "DogBuild") {
    if (!content.includes('<p class="project-live"><span class="project-live-dot" aria-hidden="true"></span>Active dogfood</p>') || liveAction >= 0 || />Live</i.test(content)) {
      console.error("homepage: DogBuild must retain active-dogfood status without a live-product claim");
      failures += 1;
    }
  } else {
    if (caseStudyAction < 0 || liveAction < 0 || liveAction > caseStudyAction || (sourceAction >= 0 && sourceAction < caseStudyAction)) {
      console.error("homepage: project actions must be ordered live product, case study, then source");
      failures += 1;
    }
    if (liveAction >= 0 && sourceAction >= 0) {
      console.error("homepage: live project cards should defer source links to their detail pages");
      failures += 1;
    }
  }
  if ((content.match(/<div class=["']tech["']>[\s\S]*?<span>/gi) || []).length !== 1 || (content.match(/<span>[^<]+<\/span>/gi) || []).length !== 3) {
    console.error("homepage: every selected project must present exactly three technology tags");
    failures += 1;
  }
}
for (const [page, html, repository] of [
  ["projects/engineering-knowledge-system.html", knowledgeSystemHtml, "https://github.com/mantoshkumar1/mantoshkumar1.github.io"],
  ["projects/photosahi.html", await readFile(join(root, "projects/photosahi.html"), "utf8"), "https://github.com/mantoshkumar1/photosahi"],
]) {
  if (!html.includes(`href="${repository}"`)) {
    console.error(`${page}: project detail page must retain its source repository`);
    failures += 1;
  }
}
for (const [page, html] of [["index.html", homeHtml], ["projects/index.html", projectsHtml]]) {
  if (!/href=["']#ask-mantosh["'][^>]*>Try the live system/i.test(html)) { console.error(`${page}: knowledge-system project must open its live Ask Mantosh experience`); failures += 1; }
}
if (!/href=["']#ask-mantosh["'][^>]*>Try Ask Mantosh/i.test(knowledgeSystemHtml)) { console.error("projects/engineering-knowledge-system.html: primary action must demonstrate Ask Mantosh instead of reloading the website"); failures += 1; }
const askMantoshClient = await readFile(join(root, "assets/js/main.js"), "utf8");
if (!/window\.location\.hash === ["']#ask-mantosh["']/.test(askMantoshClient) || !/a\[href=["']#ask-mantosh/.test(askMantoshClient)) { console.error("Ask Mantosh: live-system deep link must open the assistant on click and direct arrival"); failures += 1; }
if (!/setSuggestions\(message\.error \? \[\] : message\.followUps,[\s\S]*true\)/.test(askMantoshClient) || !/latestAssistant\?\.followUps\?\.length[\s\S]*true\)/.test(askMantoshClient)) { console.error("Ask Mantosh: one compact grounded next-question nudge must remain visible after answers and restored sessions"); failures += 1; }
for (const [page, html] of [["projects/index.html", projectsHtml], ["projects/gtt-price-calculator.html", gttHtml]]) {
  if (!/href=["']https:\/\/gtt-calculator\.streamlit\.app\/["'][^>]*>[^<]*(?:Try|live product)/i.test(html)) { console.error(`${page}: GTT live product link is missing`); failures += 1; }
}
const photoSahiHtml = await readFile(join(root, "projects/photosahi.html"), "utf8");
if ((photoSahiHtml.match(/class=["'][^"']*flow-step[^"']*["']/gi) || []).length !== 4) { console.error("projects/photosahi.html: architecture must present four visitor-readable stages"); failures += 1; }
if (!/<ol class=["']architecture-flow["'][^>]*aria-label=/i.test(photoSahiHtml)) { console.error("projects/photosahi.html: architecture flow must use an accessible ordered sequence"); failures += 1; }
if (!/Your photo stays on this device/.test(photoSahiHtml) || !/image never needs to cross a network boundary/.test(photoSahiHtml)) { console.error("projects/photosahi.html: architecture must make the local privacy boundary explicit"); failures += 1; }
if ((photoSahiHtml.match(/href=["']https:\/\/mantoshkumar1\.github\.io\/photosahi\/["']/gi) || []).length < 1) { console.error("projects/photosahi.html: live product action must remain available"); failures += 1; }
const experienceHtml = await readFile(join(root, "experience/index.html"), "utf8");
if (!/<h4>Nokia Corporation — Staff Software Engineer<\/h4>/.test(experienceHtml)) { console.error("experience: current Nokia role is missing"); failures += 1; }
if (/Infinera|acquisition/i.test(experienceHtml)) { console.error("experience: obsolete employer-transition story must stay removed"); failures += 1; }
if (!/Ranked in the top 1% in India’s GATE Computer Science &amp; IT examination/.test(experienceHtml) || !/Technical University of Munich/.test(experienceHtml)) { console.error("experience: concise GATE top-1% result and TUM education must remain visible"); failures += 1; }
if (!/<p class=["']eyebrow["']>Verified highlights<\/p>\s*<h2 id=["']verified-highlights["']>Education and recognition<\/h2>/i.test(experienceHtml)) { console.error("experience: verified highlights must follow the established eyebrow-and-heading hierarchy"); failures += 1; }
if (/<strong>Ranked in the top 1% in India’s GATE Computer Science &amp; IT examination<\/strong>/.test(experienceHtml)) { console.error("experience: GATE result should read as evidence without promotional emphasis"); failures += 1; }
if (/GATE is a prestigious national examination|About GATE/.test(experienceHtml)) { console.error("experience: detailed GATE context belongs in Ask Mantosh, not the scannable highlights list"); failures += 1; }
if (!/href=["']https:\/\/www\.linkedin\.com\/in\/mantoshk\/details\/recommendations\/["'][^>]*>Read the recommendations on LinkedIn/i.test(experienceHtml)) { console.error("experience: recommendation link must open the dedicated LinkedIn recommendations page"); failures += 1; }
if ((experienceHtml.match(/<blockquote class=["']reference-quote["']>/g) || []).length !== 2 || !/Mustafa Furkan Kaptan/.test(experienceHtml) || !/Itzhak Mordehay/.test(experienceHtml) || !/Short excerpts from public LinkedIn recommendations/.test(experienceHtml)) { console.error("experience: verified LinkedIn pull-quotes and attribution are missing"); failures += 1; }
if (!/\.reference-grid\s*\+\s*\.section-link\s*\{[^}]*margin-top:\s*0/is.test(stylesheet)) { console.error("experience: LinkedIn recommendation link must stay visually connected to its quote cards"); failures += 1; }
if (!/<section class=["']resume-section capability-section["'][\s\S]*?<h2 id=["']capabilities-title["']>How I help engineering teams<\/h2>[\s\S]*?<\/section>\s*<section class=["']resume-section skills-section["'][\s\S]*?<h2 id=["']technical-skills-title["']>Technical toolkit<\/h2>[\s\S]*?<div class=["']technical-toolkit["']/i.test(experienceHtml)) { console.error("experience: capabilities and technical skills must remain separate, ordered sections"); failures += 1; }
if (!/<div class=["']resume-actions["']>[\s\S]*href=["']\.\.\/resume\/["'][^>]*>View résumé[\s\S]*href=["']\.\.\/projects\/["'][^>]*>See projects[\s\S]*class=["']button primary["'][^>]*href=["']\.\.\/contact\/["'][^>]*>Discuss a role or project[\s\S]*<\/div>/i.test(experienceHtml)) { console.error("experience: closing actions must offer résumé, projects, and a primary role-or-project discussion"); failures += 1; }
for (const region of ["india", "germany", "canada"]) {
  if (!new RegExp(`id=["']${region}["']`, "i").test(experienceHtml)) { console.error(`experience: missing ${region} regional anchor`); failures += 1; }
}
const contactHtml = await readFile(join(root, "contact/index.html"), "utf8");
if (/senior or staff engineering role/i.test(contactHtml) || !/Staff or Principal Engineer role/.test(contactHtml)) { console.error("contact: Staff/Principal positioning is stale"); failures += 1; }
const resumeHtml = await readFile(join(root, "resume/index.html"), "utf8");
// Exact approved public copy is a contract: update its literal when the generated wording changes.
// Keep occurrence counts and rejection of additional geographic claims intact.
const approvedPublicTargeting = {
  "index.html": [
    [
      "Mantosh Kumar, Staff Software Engineer in AI infrastructure, platform, backend and automation. Seeking Staff/Principal roles in Dubai/Abu Dhabi. Can relocate.",
      4
    ],
    [
      "Platform engineering, automation, backend systems, and operational intelligence. Actively targeting Staff/Principal Backend, Platform, or AI Infrastructure roles in Dubai/Abu Dhabi.",
      1
    ],
    [
      "<strong>Actively targeting Dubai/Abu Dhabi</strong><span>Staff/Principal Backend, Platform, or AI Infrastructure roles • Available to relocate to the UAE</span>",
      1
    ]
  ],
  "contact/index.html": [
    [
      "Contact Mantosh Kumar for Staff or Principal Engineer opportunities or platform, automation, backend, and operational intelligence contracts. Actively targeting roles in Dubai/Abu Dhabi. Available to relocate to the UAE.",
      4
    ],
    [
      "<p><strong>Based in Toronto, Canada</strong> • Open to UAE opportunities • Available to relocate upon accepting an offer</p>",
      1
    ]
  ],
  "resume/index.html": [
    [
      "Resume for Staff Software Engineer Mantosh Kumar actively targeting Staff/Principal Backend, Platform, or AI Infrastructure roles in Dubai/Abu Dhabi. Available to relocate to the UAE.",
      4
    ],
    [
      "<p>Toronto-based Staff Software Engineer with 14+ years across platform engineering, automation, backend systems, networking, and operational intelligence. Actively targeting Staff or Principal Backend, Platform, or AI Infrastructure roles in Dubai/Abu Dhabi—available to relocate to the UAE.</p>",
      1
    ]
  ]
};
for (const [page, html] of [["index.html", homeHtml], ["contact/index.html", contactHtml], ["resume/index.html", resumeHtml]]) {
  let remainder = compactMarkup(html);
  let approvedCopyIntact = true;
  for (const [literal, expectedCount] of approvedPublicTargeting[page]) {
    const parts = remainder.split(literal);
    if (parts.length - 1 !== expectedCount) approvedCopyIntact = false;
    remainder = parts.join("");
  }
  if (!approvedCopyIntact || /\b(?:Dubai|Abu Dhabi|UAE|United Arab Emirates|Emirati)\b/i.test(remainder)) {
    console.error(`${page}: preserve exact approved public targeting; no additional UAE residence or authorization claims`);
    failures += 1;
  }
}
if (!/<strong>Canadian citizen<\/strong> • Work authorization: Canada • United States • India/.test(contactHtml)) { console.error("contact: citizenship or current work authorization is missing"); failures += 1; }
if (!/Toronto-based Staff Software Engineer/.test(resumeHtml) || !/Work authorization:<\/strong> Canada • United States • India/.test(resumeHtml)) { console.error("resume: location, role, or current work authorization is missing"); failures += 1; }
if (!/Ranked in the top 1%<\/strong> in India’s GATE Computer Science &amp; IT examination/.test(resumeHtml) || !/href=["']\.\.\/experience\/#capabilities["'][^>]*>See how I help engineering teams/i.test(resumeHtml)) { console.error("resume: verified highlights or capabilities bridge is missing"); failures += 1; }
if (!/<strong>M\.Sc\. in Computer Science<\/strong>/.test(resumeHtml) || !/<strong>Two Intel Heroes of Tomorrow awards<\/strong>/.test(resumeHtml) || !/<strong>Ranked in the top 1%<\/strong>/.test(resumeHtml)) { console.error("resume: verified highlights must selectively emphasize the three recruiter-scannable achievements"); failures += 1; }
if (!/<h2[^>]*>Experience<\/h2>[\s\S]*?<h2[^>]*>Focus Areas<\/h2>[\s\S]*?<h2[^>]*id=["']resume-verified-highlights["'][^>]*>Verified highlights<\/h2>[\s\S]*?href=["']\.\.\/experience\/#capabilities["'][^>]*>See how I help engineering teams/i.test(resumeHtml)) { console.error("resume: recruiter scan must flow from experience to focus areas, verified highlights, and the capabilities bridge"); failures += 1; }
if ((resumeHtml.match(/<h2 class=["']resume-section-label["'][^>]*>/g) || []).length !== 3 || !/\.resume-section h2\.resume-section-label\s*\{[^}]*color:\s*var\(--primary\);[^}]*font-size:\s*0\.8rem;[^}]*text-transform:\s*uppercase/is.test(stylesheet)) { console.error("resume: Experience, Focus Areas, and Verified Highlights must use the compact blue section-label treatment"); failures += 1; }
if (!/class=["'][^"']*resume-card[^"']*resume-summary[^"']*["']/.test(resumeHtml) || !/\.resume-summary \.experience-evidence\s*\{[^}]*padding-top:\s*0/is.test(stylesheet)) { console.error("resume: Verified Highlights must not add padding beyond the standard compact section gap"); failures += 1; }
if (!/<section[^>]+class=["'][^"']*capability-section[^"']*["'][^>]+id=["']capabilities["']/i.test(experienceHtml) && !/<section[^>]+id=["']capabilities["'][^>]+class=["'][^"']*capability-section/i.test(experienceHtml)) { console.error("experience: capabilities section needs a stable resume-link anchor"); failures += 1; }
if (/<strong>Ranked in the top 1% in India’s GATE Computer Science &amp; IT examination<\/strong>/.test(resumeHtml)) { console.error("resume: GATE result should read as evidence without promotional emphasis"); failures += 1; }
const resumeResourceActions = resumeHtml.match(/<div class=["']resume-resource-actions["'][^>]*role=["']group["'][^>]*aria-label=["']Résumé resources["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || "";
// Read complete native attributes so data-* names and quoted values cannot satisfy the contract.
function nativeAttributeValues(tag, wanted) {
  const name = /^<[a-z][\w:-]*/i.exec(tag);
  if (!name) return [];
  const attribute = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/gy;
  const values = [];
  let position = name[0].length;
  while (position < tag.length) {
    if (/^\s*\/?>$/.test(tag.slice(position))) return values;
    attribute.lastIndex = position;
    const match = attribute.exec(tag);
    if (!match) return [];
    if (match[1].toLowerCase() === wanted) values.push(match[2] ?? match[3] ?? match[4] ?? "");
    position = attribute.lastIndex;
  }
  return [];
}
const resumeOpeningTag = /<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const resumeSummaryLink = (resumeResourceActions.match(/<a\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/a>/gi) || []).some(link => {
  const tag = /^<a\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(link)?.[0] || "";
  const classes = nativeAttributeValues(tag, "class");
  const hrefs = nativeAttributeValues(tag, "href");
  return classes.length === 1 && classes[0].split(/\s+/).includes("resume-resource-link") &&
    hrefs.length === 1 && hrefs[0] === "#resume-experience" &&
    />\s*<span>Read the HTML summary<\/span>/i.test(link);
});
const resumeExperienceTargets = (resumeHtml.match(resumeOpeningTag) || [])
  .flatMap(tag => nativeAttributeValues(tag, "id")).filter(value => value === "resume-experience");
const resumeExperienceHeading = [...resumeHtml.matchAll(/(<h2\b(?:[^>"']|"[^"]*"|'[^']*')*>)Experience<\/h2>/gi)]
  .some(match => {
    const ids = nativeAttributeValues(match[1], "id");
    return ids.length === 1 && ids[0] === "resume-experience";
  });
if ((resumeResourceActions.match(/class=["'][^"']*resume-resource-link[^"']*["']/gi) || []).length !== 4 || !/>\s*<span>Download résumé<\/span>/i.test(resumeResourceActions) || !/>\s*<span>LinkedIn<\/span>/i.test(resumeResourceActions) || !/>\s*<span>GitHub<\/span>/i.test(resumeResourceActions) || !resumeSummaryLink || resumeExperienceTargets.length !== 1 || !resumeExperienceHeading) {
  console.error("resume: PDF, HTML summary, LinkedIn, and GitHub must remain prominent resource actions with a unique experience target");
  failures += 1;
}
for (const page of ["index.html", "insights/index.html"]) {
  const html = await readFile(join(root, page), "utf8");
  for (const card of html.matchAll(/<article\b[^>]*class=["'][^"']*insight-card[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)) {
    const links = card[1].match(/<a\b[^>]*href=/gi) || [];
    if (links.length !== 1) { console.error(`${page}: every full-card insight must have exactly one destination`); failures += 1; }
  }
}
const insightIndexHtml = await readFile(join(root, "insights/index.html"), "utf8");
if (!/Follow new engineering insights[\s\S]*Receive new evidence-backed notes by email\. Unsubscribe anytime\.[\s\S]*>Subscribe/i.test(insightIndexHtml) || /Choose email or RSS/i.test(insightIndexHtml)) { console.error("insights: visible subscription CTA must describe the email newsletter without presenting RSS as a user choice"); failures += 1; }
for (const page of pages.filter((entry) => entry.startsWith("projects/") && entry !== "projects/index.html")) {
  const html = await readFile(join(root, page), "utf8");
  if (!/<div class=["']inline-cta-actions["']>[\s\S]*href=["']\.\.\/experience\/["'][^>]*>View experience[\s\S]*href=["']\.\.\/contact\/["']/i.test(html)) { console.error(`${page}: closing project CTA must preserve contact context and add an explicit Experience path`); failures += 1; }
  if (!/<p class=["']project-question["']>\s*<strong>This page answers:?<\/strong>[^<]+<\/p>/i.test(html)) { console.error(`${page}: project needs one concise guiding question`); failures += 1; }
  const requiredHeadings = ["Problem", "Challenge", "My Contribution", "Engineering Decisions", "Outcome", "Evidence", "What This Project Demonstrates", "Reflection"];
  const headingPositions = requiredHeadings.map((heading) => ({ heading, position: html.search(new RegExp(`<h2[^>]*>${heading}<\\/h2>`, "i")) }));
  for (const { heading, position } of headingPositions) if (position < 0) { console.error(`${page}: missing ${heading} section`); failures += 1; }
  if (headingPositions.every(({ position }) => position >= 0) && headingPositions.some(({ position }, index) => index > 0 && position <= headingPositions[index - 1].position)) { console.error(`${page}: evidence-driven project sections are out of order`); failures += 1; }
  if (/Evidence coming soon/i.test(html)) { console.error(`${page}: empty evidence placeholders weaken evidence-first credibility`); failures += 1; }
  const evidence = /<h2[^>]*>Evidence<\/h2>([\s\S]*?)<\/section>/i.exec(html)?.[1] || "";
  if (!/class=["']project-evidence-list["']/i.test(evidence) || (evidence.match(/<div><strong>/gi) || []).length < 2) { console.error(`${page}: Evidence must present at least two available proof points or explicit limits`); failures += 1; }
  const decisions = /<section\b[^>]*class=["'][^"']*engineering-decisions[^"']*["'][^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1] || "";
  if (!/<h2[^>]*>Engineering Decisions<\/h2>/i.test(decisions)) { console.error(`${page}: project needs one consistent Engineering Decisions section`); failures += 1; }
  const decisionParagraphs = [...decisions.matchAll(/<p>([\s\S]*?)<\/p>/gi)].map((match) => match[1].replace(/<[^>]+>/g, "").trim());
  if (decisionParagraphs.length < 3 || decisionParagraphs.length > 6) { console.error(`${page}: Engineering Decisions must contain 3-6 decisions`); failures += 1; }
  if (decisionParagraphs.some((paragraph) => (paragraph.match(/[.!?](?:\s|$)/g) || []).length < 3)) { console.error(`${page}: every engineering decision must explain the choice, rationale, and trade-off concisely`); failures += 1; }
  const demonstrates = /<section\b[^>]*class=["'][^"']*project-demonstrates[^"']*["'][^>]*>([\s\S]*?)<\/section>/i.exec(html)?.[1] || "";
  if (!/<h2[^>]*>What This Project Demonstrates<\/h2>/i.test(demonstrates)) { console.error(`${page}: project needs a What This Project Demonstrates section`); failures += 1; }
  const capabilityCount = (demonstrates.match(/<h3>/gi) || []).length;
  if (capabilityCount < 4 || capabilityCount > 6) { console.error(`${page}: demonstrated-capability card must contain 4-6 tailored capabilities`); failures += 1; }
  if (!/class=["']project-demonstrates-summary["']/i.test(demonstrates)) { console.error(`${page}: demonstrated-capability card needs one closing summary`); failures += 1; }
  const related = /<nav class=["']project-related["'][^>]*>[\s\S]*?<h2>Continue Exploring<\/h2>([\s\S]*?)<\/nav>/i.exec(html)?.[1] || "";
  if ((related.match(/<a\s+href=/gi) || []).length !== 4 || !/Related Project[\s\S]*Related Insight[\s\S]*Engineering Principle[\s\S]*Ask Mantosh/i.test(related)) { console.error(`${page}: related knowledge must connect one project, insight, principle, and Ask Mantosh`); failures += 1; }
  if (!/<section\b[^>]*class=["'][^"']*project-reflection[^"']*["'][^>]*>[\s\S]*?<h2[^>]*>Reflection<\/h2>[\s\S]*?<p>[\s\S]+?<\/p>[\s\S]*?<\/section>\s*<nav class=["']project-related["'][\s\S]*?<\/nav>\s*<div class=["']inline-cta["']/i.test(html)) { console.error(`${page}: project must close with Reflection, related knowledge, then its CTA`); failures += 1; }
}
for (const page of pages.filter((entry) => entry.startsWith("insights/") && entry !== "insights/index.html")) {
  const html = await readFile(join(root, page), "utf8");
  if (!/class=["'][^"']*page-shell[^"']*reading-shell[^"']*["']/i.test(html)) { console.error(`${page}: article needs compact reading-shell spacing`); failures += 1; }
  if (!/class=["'][^"']*case-study[^"']*reading-page[^"']*["']/i.test(html)) { console.error(`${page}: article needs compact reading-page spacing`); failures += 1; }
  if (!/href=["']\.\.\/newsletter\/["'][^>]*>Get new insights by email/i.test(html)) { console.error(`${page}: article needs a closing newsletter action`); failures += 1; }
}
if (failures) process.exit(1);
console.log(`SEO audit passed for ${pages.length} indexable pages.`);
