const fs = require('fs');
const path = require('path');

const FULL_PENSION_WEEKLY = 241.30;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// Real DWP timetable: SPA rises 66→67 gradually for those born 6 Apr 1960 – 5 Mar 1961
// (one extra month per birth-month in that band), flat 67 before/after that band until 1977+.
// Source: gov.uk state pension age timetable.
function spaForBirth(year, month) {
  const cutoffStart = 1960 * 12 + 4; // 6 Apr 1960
  const cutoffEnd = 1961 * 12 + 3;   // 6 Mar 1961 (flat 67 from here)
  const ym = year * 12 + month;
  if (ym < cutoffStart) return { years: 66, months: 0 };
  if (ym >= cutoffEnd) {
    if (year < 1977 || (year === 1977 && month < 4)) return { years: 67, months: 0 };
    return { years: 68, months: 0 };
  }
  const idx = ym - cutoffStart; // 0..10
  return { years: 66, months: idx + 1 };
}

function getSPA(year) {
  // representative flat SPA for years where it doesn't vary by birth month
  if (year < 1960) return 66;
  if (year < 1977) return 67;
  return 68;
}

function getRetirementYear(birthYear, spa) {
  return birthYear + spa;
}

// GSC gap fix (2026-08-15): born-1966 page-queries showed a real cluster at pos 6-8, 0% CTR, for
// "born 1966 when can i retire" phrasing (~128 impr/90d combined) — the old title/meta never used the
// word "retire". Only 1966 has verified GSC evidence; other years share the same query *shape* but are
// unverified, so this is a phased rollout with 1965/1967 held out as directional controls (not a
// powered A/B — search intensity isn't symmetric across cohorts approaching different SPA dates).
// Remove this branch and apply the new title to all years after the 2026-11-15 measurement window
// (needs ~2-3 months of accumulated impressions at ~40-45/month to read CTR; don't read results earlier).
const TREATED_YEARS = [1966];

// Born 1960 and 1961: own content, because State Pension age depends on the exact birth date.
// Source: GOV.UK State Pension age timetable, Table 4 (Pensions Act 2014) and its notes.
// "Date reached" ranges = birth date range + that age.
const EXACT_YEARS = {
  1960: {
    spaLabel: '66 to 66y 9m',
    window: 'January 2026 – September 2027',
    rows: [
      ['1 January – 5 April 1960', '66', '1 January – 5 April 2026'],
      ['6 April – 5 May 1960', '66 and 1 month', '6 May – 5 June 2026'],
      ['6 May – 5 June 1960', '66 and 2 months', '6 July – 5 August 2026'],
      ['6 June – 5 July 1960', '66 and 3 months', '6 September – 5 October 2026'],
      ['6 July – 5 August 1960', '66 and 4 months', '6 November – 5 December 2026'],
      ['6 August – 5 September 1960', '66 and 5 months', '6 January – 5 February 2027'],
      ['6 September – 5 October 1960', '66 and 6 months', '6 March – 5 April 2027'],
      ['6 October – 5 November 1960', '66 and 7 months', '6 May – 5 June 2027'],
      ['6 November – 5 December 1960', '66 and 8 months', '6 July – 5 August 2027'],
      ['6 – 31 December 1960', '66 and 9 months', '6 – 30 September 2027'],
    ],
    monthEnd: 'If you were born on 31 July 1960, you reach State Pension age on 30 November 2026. If you were born on 31 December 1960, you reach it on 30 September 2027.',
    other: 1961,
  },
  1961: {
    spaLabel: '66y 9m to 67',
    window: 'October 2027 – December 2028',
    rows: [
      ['1 – 5 January 1961', '66 and 9 months', '1 – 5 October 2027'],
      ['6 January – 5 February 1961', '66 and 10 months', '6 November – 5 December 2027'],
      ['6 February – 5 March 1961', '66 and 11 months', '6 January – 5 February 2028'],
      ['6 March – 31 December 1961', '67', '6 March – 31 December 2028'],
    ],
    monthEnd: 'If you were born on 31 January 1961, you reach State Pension age on 30 November 2027.',
    other: 1960,
  },
};

function calcPension(niYears) {
  if (niYears < 10) return 0;
  return Math.min(niYears, 35) / 35 * FULL_PENSION_WEEKLY;
}

for (let year = 1955; year <= 1975; year++) {
  const isTreated = TREATED_YEARS.includes(year);
  // 1960 and 1961 straddle the graduated 66→67 band — SPA varies by birth month within the year
  const isMixed = year === 1960 || year === 1961;
  const spa = getSPA(year);
  const retYear = getRetirementYear(year, spa);
  const now = new Date();
  const yearsLeft = retYear - now.getFullYear();

  // min/max SPA actually reachable within this birth year, for accurate mixed-year copy
  const fmtSPA = (b) => b.months ? `${b.years}y${b.months}m` : String(b.years);
  const retDateFor = (month, b) => {
    const totalMonths = (month - 1) + b.months;
    return year + b.years + Math.floor(totalMonths / 12);
  };
  const allMonths = Array.from({ length: 12 }, (_, i) => spaForBirth(year, i + 1));
  const minBand = allMonths.reduce((a, b) => (a.years * 12 + a.months) <= (b.years * 12 + b.months) ? a : b);
  const maxBand = allMonths.reduce((a, b) => (a.years * 12 + a.months) >= (b.years * 12 + b.months) ? a : b);
  const minRetYear = Math.min(...allMonths.map((b, i) => retDateFor(i + 1, b)));
  const maxRetYear = Math.max(...allMonths.map((b, i) => retDateFor(i + 1, b)));

  const exact = EXACT_YEARS[year];
  const spaLabel = exact ? exact.spaLabel : (isMixed ? `${fmtSPA(minBand)}–${fmtSPA(maxBand)}` : String(spa));
  const retYearLabel = isMixed ? `${minRetYear}–${maxRetYear}` : String(retYear);
  const yearsLeftNote = isMixed
    ? `Your exact date depends on your birth month — use the calculator above for your precise state pension age and retirement date.`
    : (yearsLeft > 0 ? `That is approximately ${yearsLeft} years from now.` : `You may already be eligible to claim.`);
  const yearsLeftNoteAlt = isMixed
    ? `This depends on your exact birth month — use the calculator above for your precise date.`
    : (yearsLeft > 0 ? `That means you have approximately ${yearsLeft} years until retirement.` : `You may already be eligible to claim — check your entitlement at gov.uk.`);

  const pension35 = FULL_PENSION_WEEKLY.toFixed(2);
  const pension30 = calcPension(30).toFixed(2);
  const pension20 = calcPension(20).toFixed(2);
  const slug = `born-${year}`;

  const pageTitle = exact ? `Born in ${year}? Your Exact UK State Pension Date by Birthday`
    : isTreated ? `Born in ${year}? When Can I Retire | UK State Pension Age` : `State Pension Age Calculator Born ${year} — When Will I Get My UK State Pension?`;
  const pageDesc = exact ? `Born in ${year}: State Pension age is ${spaLabel}, reached between ${exact.window.replace(' – ', ' and ')}. Find your date by birthday in the official timetable.`
    : isTreated ? `Born in ${year}, your UK State Pension age is ${spaLabel} — you can claim from ${retYearLabel}. Calculate your exact date and weekly amount.` : `Born in ${year}? Your UK state pension age is ${spaLabel}. You will reach state pension age in ${retYearLabel}. Calculate your exact retirement date and estimated weekly pension amount. Free.`;

  const bandsText = exact ? exact.rows.map(r => `born ${r[0]}: age ${r[1]}, reached ${r[2]}`).join('; ') : '';
  const answerAge = exact ? `It depends on your exact date of birth: ${bandsText}.` : '';
  const answerWhen = exact ? `Between ${exact.window.replace(' – ', ' and ')}, depending on your birthday. ${exact.monthEnd}` : '';
  const answerClaim = 'No. You have to claim it. If you have not received an invitation letter and you are within 3 months of your State Pension age, you can request an invitation code. If you reach State Pension age in the next 4 months, you can also claim by phone.';

  const ldAge = exact ? answerAge : `If you were born in ${year}, your UK state pension age is ${spaLabel}. You will be able to claim your state pension from ${retYearLabel}. ${yearsLeftNote}`;
  const ldWhen = exact ? answerWhen : `If you were born in ${year}, you will reach state pension age (${spaLabel}) in ${retYearLabel}. Your exact retirement date depends on your specific birth month. Use our calculator above to get your precise retirement date based on your birth month.`;
  const ldClaim = exact ? `,
        {
          "@type": "Question",
          "name": "Is the State Pension paid automatically if I was born in ${year}?",
          "acceptedAnswer": { "@type": "Answer", "text": "${answerClaim}" }
        }` : '';

  const visAge = exact ? answerAge : `If you were born in ${year}, your UK state pension age is <strong>${spaLabel}</strong>. You can claim your state pension from <strong>${retYearLabel}</strong>. Your exact date depends on your specific birth month — use the calculator above to find your precise retirement date.`;
  const visExtra = exact ? `
  <div class="faq-item">
    <button class="faq-q" onclick="toggleFaq(this)">When exactly will I reach state pension age if born in ${year}?</button>
    <div class="faq-a">${answerWhen}</div>
  </div>
  <div class="faq-item">
    <button class="faq-q" onclick="toggleFaq(this)">Is the State Pension paid automatically if I was born in ${year}?</button>
    <div class="faq-a">${answerClaim}</div>
  </div>` : '';

  const thirdCard = exact
    ? `<div class="s-stat"><div class="sv" style="font-size:1rem">${exact.window}</div><div class="sl">Date reached</div></div>`
    : `<div class="s-stat"><div class="sv">${yearsLeft > 0 ? yearsLeft + ' yrs' : 'Now'}</div><div class="sl">${yearsLeft > 0 ? 'Years to go' : 'Already eligible'}</div></div>`;

  const dayField = exact ? `

    <div class="form-group">
      <label>Birth Day</label>
      <select id="birthDay">
        ${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}
      </select>
    </div>` : '';

  const factsPara = exact
    ? `People born in ${year} do not share one State Pension age. It rises from 66 to 67 month by month for anyone born between 6 April 1960 and 5 March 1961, so two people born in ${year} can start on different dates. See also <a href="/born-${exact.other}/">born in ${exact.other}</a>.`
    : `If you were born in ${year}, you fall into the <strong>state pension age ${spaLabel}</strong> cohort. The earliest you can claim your state pension is in <strong>${retYearLabel}</strong>. ${yearsLeftNoteAlt}`;

  const exactSection = exact ? `

  <h2 style="margin-top:0">When Will I Get My State Pension if Born in ${year}?</h2>
  <p>People born in ${year} reach State Pension age between <strong>${exact.window.replace(' – ', ' and ')}</strong>. Find your date of birth in the table.</p>
  <div style="overflow-x:auto">
  <table class="data-table">
    <thead><tr><th>Date of birth</th><th>State Pension age</th><th>Date reached</th></tr></thead>
    <tbody>
${exact.rows.map(r => `      <tr><td>${r[0]}</td><td>${r[1]}</td><td class="hl">${r[2]}</td></tr>`).join('\n')}
    </tbody>
  </table>
  </div>
  <p>${exact.monthEnd}</p>
  <p style="font-size:.82rem">Source: <a href="https://www.gov.uk/government/publications/state-pension-age-timetable/state-pension-age-timetable">GOV.UK State Pension age timetable</a> (Pensions Act 2014).</p>

  <h2>How to Claim if You Were Born in ${year}</h2>
  <p>${answerClaim.replace('No. You have to claim it.', 'The State Pension is not paid automatically: you have to claim it.')} See <a href="https://www.gov.uk/new-state-pension/how-to-claim">how to claim on GOV.UK</a>. You can also delay claiming: see the <a href="/deferral/">deferral calculator</a>.</p>` : '';

  // Exact retirement date from day, month and year; same month-end rule as the GOV.UK notes.
  const exactScript = exact ? `

function exactDate() {
  const d = parseInt(document.getElementById('birthDay').value);
  const m = parseInt(document.getElementById('birthMonth').value);
  if (new Date(${year}, m - 1, d).getMonth() !== m - 1) return 'Invalid date';
  if (m === 2 && d === 29) return 'See GOV.UK';
  let extra = (${year} * 12 + m) - (1960 * 12 + 4) + (d >= 6 ? 1 : 0);
  extra = Math.max(0, Math.min(12, extra));
  const total = m - 1 + extra;
  const y = ${year} + 66 + Math.floor(total / 12);
  const mm = total % 12;
  return Math.min(d, new Date(y, mm + 1, 0).getDate()) + ' ' + MONTHS[mm] + ' ' + y;
}` : '';

  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${pageTitle}</title>
<meta name="description" content="${pageDesc}">
<meta name="keywords" content="state pension age calculator born ${year}, when will i get my state pension born ${year}, uk state pension ${year} birth year, british state pension born ${year}, state pension age ${year}${isTreated ? `, born ${year} when can i retire` : ''}">
<link rel="canonical" href="https://state-pension-calculator.co.uk/born-${year}/">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.png" type="image/png">
<meta property="og:title" content="State Pension Age for People Born in ${year} — UK Calculator">
<meta property="og:description" content="${exact ? pageDesc : `Born in ${year}: your state pension age is ${spaLabel}, retirement from ${retYearLabel}. Calculate your estimated weekly pension based on your NI years.`}">
<meta property="og:type" content="website">
<meta property="og:url" content="https://state-pension-calculator.co.uk/born-${year}/">
<meta property="og:image" content="https://state-pension-calculator.co.uk/og-image.svg">
<meta name="twitter:card" content="summary_large_image">

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      "name": "UK State Pension Calculator — Born ${year}",
      "url": "https://state-pension-calculator.co.uk/born-${year}/",
      "description": "State pension age and amount calculator for people born in ${year}.",
      "applicationCategory": "FinanceApplication",
      "operatingSystem": "Any",
      "inLanguage": "en-GB",
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "GBP" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "What is the state pension age if I was born in ${year}?",
          "acceptedAnswer": { "@type": "Answer", "text": "${ldAge}" }
        },
        {
          "@type": "Question",
          "name": "How much state pension will I get if I was born in ${year}?",
          "acceptedAnswer": { "@type": "Answer", "text": "If you were born in ${year} and have 35 qualifying National Insurance years, you will receive the full new state pension of £${pension35} per week (£${(parseFloat(pension35)*52).toFixed(0)} per year) at the 2026/27 rate. With 30 NI years you would get £${pension30}/week, and with 20 NI years £${pension20}/week." }
        },
        {
          "@type": "Question",
          "name": "When exactly will I reach state pension age if born in ${year}?",
          "acceptedAnswer": { "@type": "Answer", "text": "${ldWhen}" }
        }${ldClaim}
      ]
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://state-pension-calculator.co.uk/" },
        { "@type": "ListItem", "position": 2, "name": "Born ${year}", "item": "https://state-pension-calculator.co.uk/born-${year}/" }
      ]
    },
    {
      "@type": "Organization",
      "name": "UK State Pension Calculator",
      "legalName": "Gesmine-Invest Limited",
      "identifier": { "@type": "PropertyValue", "propertyID": "UK Company Number", "value": "14120136" },
      "address": { "@type": "PostalAddress", "streetAddress": "Hardy House, 269 Poynders Gardens", "addressLocality": "London", "postalCode": "SW4 8PQ", "addressCountry": "GB" }
    }
  ]
}
<\/script>

<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root { --brand: #1e4d8c; --brand-dark: #0f2d5a; --brand-light: #e8f0fb; --text: #1a1a2e; --muted: #64748b; --border: #e2e8f0; --bg: #f8fafc; --radius: 12px; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: var(--text); background: var(--bg); font-size: 16px; line-height: 1.65; }
  header { background: linear-gradient(135deg, var(--brand-dark) 0%, var(--brand) 100%); color: white; padding: 52px 20px 88px; text-align: center; }
  header .badge { display: inline-block; background: rgba(255,255,255,.15); border: 1px solid rgba(255,255,255,.3); border-radius: 20px; padding: 4px 14px; font-size: 0.78rem; font-weight: 600; letter-spacing: .4px; margin-bottom: 16px; }
  header h1 { font-size: clamp(1.4rem, 4vw, 2rem); font-weight: 800; margin-bottom: 12px; }
  header p { color: rgba(255,255,255,.9); font-size: 1rem; max-width: 580px; margin: 0 auto; }
  .container { max-width: 820px; margin: 0 auto; padding: 0 20px; }
  .tool-wrapper { margin: -56px auto 56px; }
  .tool-card { background: white; border-radius: var(--radius); box-shadow: 0 8px 40px rgba(0,0,0,0.12); border: 1px solid var(--border); padding: 32px 28px; }
  .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 24px; }
  @media (max-width: 480px) { .summary-grid { grid-template-columns: 1fr 1fr; } .tool-card { padding: 20px 16px; } }
  .s-stat { background: var(--brand-light); border-radius: 10px; padding: 18px; text-align: center; }
  .s-stat .sv { font-size: 1.5rem; font-weight: 900; color: var(--brand); }
  .s-stat .sl { font-size: 0.75rem; color: var(--muted); margin-top: 3px; }
  .form-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
  label { font-size: 0.79rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .5px; }
  select, input[type=number] { border: 2px solid var(--border); border-radius: 8px; padding: 12px 14px; font-size: 1rem; color: var(--text); background: white; width: 100%; }
  select:focus, input[type=number]:focus { outline: none; border-color: var(--brand); }
  .ni-row { display: flex; gap: 12px; align-items: center; }
  .ni-row input[type=range] { flex: 1; accent-color: var(--brand); }
  .ni-val { font-size: 1.4rem; font-weight: 800; color: var(--brand); min-width: 36px; text-align: center; }
  .calc-btn { width: 100%; margin-top: 8px; padding: 16px; background: var(--brand); color: white; border: none; border-radius: 10px; font-size: 1.05rem; font-weight: 700; cursor: pointer; }
  .calc-btn:hover { background: var(--brand-dark); }
  .result { display: none; margin-top: 24px; }
  .result-hero { background: linear-gradient(135deg, var(--brand-dark), var(--brand)); border-radius: 10px; padding: 24px; color: white; text-align: center; }
  .result-hero .rl { font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; opacity: .8; margin-bottom: 4px; }
  .result-hero .ra { font-size: 2.4rem; font-weight: 900; }
  .result-hero .rs { font-size: 0.88rem; opacity: .85; margin-top: 4px; }
  .r-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 14px; }
  .r-stat { background: var(--brand-light); border-radius: 8px; padding: 12px; text-align: center; }
  .r-stat .sv { font-size: 1.1rem; font-weight: 800; color: var(--brand); }
  .r-stat .sl { font-size: 0.7rem; color: var(--muted); margin-top: 2px; }
  .fca-notice { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 14px; margin-top: 14px; font-size: 0.78rem; color: #78350f; }
  .content { padding-bottom: 64px; }
  h2 { font-size: 1.2rem; font-weight: 800; margin: 44px 0 14px; }
  p { color: #374151; margin-bottom: 14px; line-height: 1.75; }
  .data-table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 0.88rem; }
  .data-table th { background: var(--brand); color: white; padding: 10px 14px; text-align: left; }
  .data-table td { padding: 10px 14px; border-bottom: 1px solid var(--border); }
  .data-table tr:nth-child(even) td { background: #f8faff; }
  .hl { font-weight: 700; color: var(--brand); }
  .cta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 44px 0; }
  @media (max-width: 560px) { .cta-grid { grid-template-columns: 1fr; } }
  .cta-card { background: #0f2d5a; color: white; border-radius: var(--radius); padding: 24px 20px; }
  .cta-card h3 { color: white; font-size: 1rem; margin-bottom: 8px; }
  .cta-card p { color: rgba(255,255,255,.85); font-size: 0.85rem; margin-bottom: 14px; }
  .cta-btn { display: block; text-align: center; text-decoration: none; padding: 11px 16px; border-radius: 8px; font-weight: 700; font-size: 0.88rem; }
  .cta-btn.white { background: white; color: var(--brand-dark); }
  .cta-btn.gold { background: #f59e0b; color: #1a1a2e; }
  .back-link { display: inline-flex; align-items: center; gap: 6px; color: var(--brand); text-decoration: none; font-weight: 600; font-size: 0.88rem; margin-bottom: 32px; }
  .faq-item { border-bottom: 1px solid var(--border); }
  .faq-q { width: 100%; background: none; border: none; text-align: left; padding: 16px 0; font-size: 0.9rem; font-weight: 600; cursor: pointer; display: flex; justify-content: space-between; align-items: center; color: var(--text); }
  .faq-q::after { content: '+'; font-size: 1.2rem; color: var(--brand); flex-shrink: 0; margin-left: 12px; }
  .faq-q.open::after { content: '−'; }
  .faq-a { display: none; padding: 0 0 14px; font-size: 0.87rem; color: #4b5563; line-height: 1.75; }
  .faq-a.open { display: block; }
  footer { background: #0f172a; color: #94a3b8; text-align: center; padding: 28px 20px; font-size: 0.78rem; }
  footer p { color: #94a3b8; }
  footer a { color: #cbd5e1; }
  .fca-footer { background: #1e293b; border-radius: 8px; padding: 12px 16px; margin-bottom: 14px; font-size: 0.76rem; color: #94a3b8; }
  .eeat-section { background: white; border: 1px solid var(--border); border-radius: var(--radius); padding: 28px; margin-top: 28px; box-shadow: 0 4px 20px rgba(15,45,90,.05); }
  .eeat-title { font-size: 1.15rem; font-weight: 800; color: var(--brand-dark); margin-bottom: 18px; display: flex; align-items: center; gap: 10px; border-bottom: 2px solid var(--brand-light); padding-bottom: 10px; }
  .eeat-compliance-item { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 16px; }
  .eeat-compliance-item:last-child { margin-bottom: 0; }
  .eeat-compliance-icon { color: var(--brand); flex-shrink: 0; margin-top: 3px; }
  .eeat-compliance-text h4 { font-size: 0.92rem; font-weight: 700; color: var(--brand-dark); margin-bottom: 2px; }
  .eeat-compliance-text p { font-size: 0.85rem; color: var(--muted); line-height: 1.5; margin-bottom: 0; }
  .eeat-compliance-text a { color: var(--brand); text-decoration: underline; }
</style>
</head>
<body>

<header>
  <div class="container">
    <div class="badge">🇬🇧 Born ${year} · State Pension Age: ${spaLabel}</div>
    <h1>State Pension Age Calculator — Born in ${year}</h1>
    <p>If you were born in ${year}, your UK state pension age is <strong>${spaLabel}</strong>. You can claim from <strong>${retYearLabel}</strong>. Enter your NI years below to estimate your weekly amount.</p>
  </div>
</header>

<div class="container">
<div class="tool-wrapper">
  <div class="tool-card">

    <div class="summary-grid">
      <div class="s-stat"><div class="sv">${spaLabel}</div><div class="sl">State Pension Age</div></div>
      <div class="s-stat"><div class="sv">${retYearLabel}</div><div class="sl">Earliest Claim Year</div></div>
      ${thirdCard}
    </div>${dayField}

    <div class="form-group">
      <label>Birth Month</label>
      <select id="birthMonth">
        ${MONTHS.map((m,i) => `<option value="${i+1}">${m}</option>`).join('')}
      </select>
    </div>

    <div class="form-group">
      <label>Your NI Qualifying Years</label>
      <div class="ni-row">
        <input type="range" id="niSlider" min="0" max="45" value="20"
          oninput="document.getElementById('niVal').textContent=this.value; document.getElementById('niNum').value=this.value">
        <div class="ni-val" id="niVal">20</div>
      </div>
      <input type="number" id="niNum" min="0" max="45" value="20" placeholder="Or type here"
        oninput="this.value=Math.min(45,Math.max(0,this.value||0)); document.getElementById('niSlider').value=this.value; document.getElementById('niVal').textContent=this.value">
    </div>

    <button class="calc-btn" onclick="calculate()">Calculate My Pension →</button>

    <div class="result" id="result">
      <div class="result-hero">
        <div class="rl">Estimated Weekly State Pension</div>
        <div class="ra" id="r-weekly"></div>
        <div class="rs" id="r-sub"></div>
      </div>
      <div class="r-grid">
        <div class="r-stat"><div class="sv" id="r-monthly"></div><div class="sl">Per month</div></div>
        <div class="r-stat"><div class="sv" id="r-annual"></div><div class="sl">Per year</div></div>
        <div class="r-stat"><div class="sv" id="r-retdate"></div><div class="sl">Retirement date</div></div>
      </div>
      <div class="fca-notice">ℹ️ This tool provides information only and does not constitute financial advice. For your official forecast, visit <a href="https://www.gov.uk/check-state-pension">gov.uk/check-state-pension</a>.</div>
    </div>

  </div>
</div>

<div class="content">
  <a href="/" class="back-link">← Back to main calculator</a>${exactSection}

  <h2>State Pension Facts for People Born in ${year}</h2>
  <p>${factsPara}</p>

  <p>To receive the <strong>full new state pension of £${pension35} per week</strong>, you need 35 qualifying National Insurance years. If you started work at 21, by ${maxRetYear} you would have accumulated ${maxRetYear - year - 21} potential qualifying years (assuming no gaps).</p>

  <table class="data-table">
    <thead><tr><th>NI Years</th><th>Weekly Pension</th><th>Annual Pension</th><th>vs Full Pension</th></tr></thead>
    <tbody>
      <tr><td>10 years (min)</td><td>£${calcPension(10).toFixed(2)}</td><td>£${Math.round(calcPension(10)*52).toLocaleString()}</td><td>29%</td></tr>
      <tr><td>20 years</td><td>£${calcPension(20).toFixed(2)}</td><td>£${Math.round(calcPension(20)*52).toLocaleString()}</td><td>57%</td></tr>
      <tr><td>25 years</td><td>£${calcPension(25).toFixed(2)}</td><td>£${Math.round(calcPension(25)*52).toLocaleString()}</td><td>71%</td></tr>
      <tr><td>30 years</td><td>£${calcPension(30).toFixed(2)}</td><td>£${Math.round(calcPension(30)*52).toLocaleString()}</td><td>86%</td></tr>
      <tr><td class="hl">35 years (full)</td><td class="hl">£${pension35}</td><td class="hl">£${Math.round(parseFloat(pension35)*52).toLocaleString()}</td><td class="hl">100%</td></tr>
    </tbody>
  </table>

  <div class="cta-grid">
    <div class="cta-card">
      <h3>🐝 Consolidate Your Pensions</h3>
      <p>Have workplace pensions from previous jobs? PensionBee combines them into one clear plan — helping you plan your retirement income alongside your state pension.</p>
      <a href="https://www.pensionbee.com/" class="cta-btn white" target="_blank" rel="noopener sponsored">Find My Lost Pensions →</a>
    </div>
    <div class="cta-card">
      <h3>👔 Get Pension Advice</h3>
      <p>Should you defer your state pension? Buy missing NI years? An FCA-authorised IFA can give personalised guidance for your ${year} birth year situation.</p>
      <a href="https://www.unbiased.co.uk/" class="cta-btn gold" target="_blank" rel="noopener sponsored">Find an IFA Near Me →</a>
    </div>
  </div>

  <h2>Frequently Asked Questions — Born in ${year}</h2>
  <div class="faq-item">
    <button class="faq-q" onclick="toggleFaq(this)">What is the state pension age if I was born in ${year}?</button>
    <div class="faq-a">${visAge}</div>
  </div>${visExtra}
  <div class="faq-item">
    <button class="faq-q" onclick="toggleFaq(this)">How much state pension will I get if born in ${year}?</button>
    <div class="faq-a">With 35 qualifying NI years, you will receive the full new state pension of <strong>£${pension35}/week</strong> (£${Math.round(parseFloat(pension35)*52).toLocaleString()}/year) at 2026/27 rates. With 30 years: £${calcPension(30).toFixed(2)}/week. With 20 years: £${calcPension(20).toFixed(2)}/week. You need a minimum of 10 NI years to receive any state pension.</div>
  </div>
  <div class="faq-item">
    <button class="faq-q" onclick="toggleFaq(this)">Can I boost my state pension if I was born in ${year}?</button>
    <div class="faq-a">Yes. If you have gaps in your NI record, you can pay voluntary Class 3 contributions (approximately £956.80 per year at 2026/27 rates) to fill them. Each year bought adds £358.50/year to your state pension for life — typically paying off within 2–3 years of retirement. Check your NI record at gov.uk to see which years you can fill.</div>
  </div>
</div>
</div>

<div class="container">
  <div class="eeat-section">
    <h2 class="eeat-title">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color:var(--brand);"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg>
      Transparency &amp; Methodology
    </h2>
    <div class="eeat-compliance-item">
      <svg class="eeat-compliance-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>
      <div class="eeat-compliance-text"><h4>Independent, deterministic estimator</h4><p>Applies public DWP/HMRC statutory rates (2026/27) with no AI estimate. For your personal official forecast, use <a href="https://www.gov.uk/check-state-pension" target="_blank" rel="noopener">gov.uk/check-state-pension</a>.</p></div>
    </div>
    <div class="eeat-compliance-item">
      <svg class="eeat-compliance-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
      <div class="eeat-compliance-text"><h4>Not financial advice</h4><p>Not FCA-regulated itself — for personalised guidance consult an adviser via the <a href="https://register.fca.org.uk/" target="_blank" rel="noopener">FCA Register</a> or free <a href="https://www.moneyhelper.org.uk/" target="_blank" rel="noopener">MoneyHelper</a> service.</p></div>
    </div>
    <div class="eeat-compliance-item">
      <svg class="eeat-compliance-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"></path><path d="M9 18c-4.51 2-5-2-7-2"></path></svg>
      <div class="eeat-compliance-text"><h4>Open source</h4><p>Formulas and page generator are public on <a href="https://github.com/sadiyaqeen92639572-cloud/uk-state-pension-calculator" target="_blank" rel="noopener">GitHub</a>.</p></div>
    </div>
  </div>
</div>

<footer>
  <div class="container">
    <div class="fca-footer">This tool provides information only — not financial advice. For your official state pension forecast, visit <a href="https://www.gov.uk/check-state-pension">gov.uk/check-state-pension</a>. Based on 2026/27 DWP rates.</div>
    <p>Born ${year} state pension guide · <a href="/">Main Calculator</a> · <a href="/born-${year-1}/">Born ${year-1}</a> · <a href="/born-${year+1}/">Born ${year+1}</a></p>
    <p>More calculators: <a href="/deferral/">State Pension Deferral Calculator</a> · <a href="/ni-gaps/">NI Gaps Calculator</a> · <a href="/voluntary-contributions/">Voluntary NI Contributions</a></p>
    <p style="font-size:.72rem;margin-top:8px;">State Pension calculator is part of Gesmine-Invest Limited, registered UK company number 14120136, registered office address at Hardy House, 269 Poynders Gardens, London, London, United Kingdom, SW4 8PQ.</p>
  </div>
</footer>

<script>
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// Real DWP timetable: SPA rises 66→67 gradually for those born 6 Apr 1960 – 5 Mar 1961.
function spaForBirth(year, month) {
  const cutoffStart = 1960 * 12 + 4;
  const cutoffEnd = 1961 * 12 + 3;
  const ym = year * 12 + month;
  if (ym < cutoffStart) return { years: 66, months: 0 };
  if (ym >= cutoffEnd) {
    if (year < 1977 || (year === 1977 && month < 4)) return { years: 67, months: 0 };
    return { years: 68, months: 0 };
  }
  return { years: 66, months: (ym - cutoffStart) + 1 };
}

function calculate() {
  const birthMonth = parseInt(document.getElementById('birthMonth').value);
  const niYears = parseInt(document.getElementById('niNum').value) || 0;
  const spa = spaForBirth(${year}, birthMonth);
  const totalMonths = (birthMonth - 1) + spa.months;
  const retYear = ${year} + spa.years + Math.floor(totalMonths / 12);
  const retDate = MONTHS[totalMonths % 12] + ' ' + retYear;
  const pension = niYears < 10 ? 0 : Math.min(niYears, 35) / 35 * 241.30;
  const monthly = pension * 52 / 12;
  const annual = pension * 52;
  document.getElementById('r-weekly').textContent = niYears < 10 ? '£0.00/week' : '£' + pension.toFixed(2) + '/week';
  document.getElementById('r-sub').textContent = niYears < 10 ? 'Need at least 10 NI years' : 'Based on ' + niYears + ' qualifying NI years · 2026/27 rates';
  document.getElementById('r-monthly').textContent = '£' + monthly.toFixed(2);
  document.getElementById('r-annual').textContent = '£' + Math.round(annual).toLocaleString();
  document.getElementById('r-retdate').textContent = ${exact ? 'exactDate()' : 'retDate'};
  document.getElementById('result').style.display = 'block';
  document.getElementById('result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function toggleFaq(btn) {
  btn.classList.toggle('open');
  btn.nextElementSibling.classList.toggle('open');
}${exactScript}
</script>
</body>
</html>`;

  const dir = path.join(__dirname, slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  console.log(`✅ Generated: ${slug}/ (SPA: ${spaLabel}, Retirement: ${retYearLabel})`);
}

console.log('\nDone — 21 pages generated.');
