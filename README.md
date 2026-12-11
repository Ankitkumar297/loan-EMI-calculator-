# EMIwise

A browser-only loan EMI calculator built with React, TypeScript, Vite, Tailwind CSS, Recharts, and Lucide. It calculates monthly reducing-balance repayments and lets you inspect schedules, model prepayments, and compare offers. No account, API, or server-side processing is required.

## Setup

Requires Node.js 20 or later.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. To verify the project:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run build` creates the production site in `dist/`. You can preview it with `npm run preview` after building.

## Features

- Editable amount, annual rate, and tenure with synchronized sliders; years and months preserve equivalent tenure.
- EMI, principal, interest, repayment, processing fee, total borrowing cost, and exact completion date.
- One-time or monthly prepayments with interest savings and a revised repayment schedule.
- Comparison of up to three offers for the same principal, including processing fees.
- Monthly and yearly schedules, expandable year groups, outstanding balance and payment composition charts, and rate sensitivity.
- CSV exports for original and revised schedules; PDF summary, print view, clipboard summary, and shareable calculator URL.
- Up to ten saved calculations in this browser, plus automatic restoration of the last valid configuration.

## Architecture

`src/finance.ts` holds typed validation, EMI and amortization calculations, date handling, comparison, and CSV generation. `src/LoanCalculator.tsx` provides the main calculator, schedule, and export controls. `src/Advanced.tsx` contains the prepayment, comparison, and insight panels. `src/Charts.tsx` contains Recharts visualizations. Advanced panels, charts, and jsPDF load only when needed. Tests in `src/*.test.*` cover financial invariants and user interactions.

## Calculation method and assumptions

For principal `P`, monthly interest rate `r = annual rate / 1200`, and tenure `n` months, EMI is `P × r / (1 − (1 + r)^−n)`. At zero interest, EMI is `P / n`. EMI and monthly interest are rounded to the nearest paisa. Principal is the EMI minus that month's interest, capped at the opening balance. The final installment is adjusted to clear the balance exactly.

The first EMI defaults to the first day of the next calendar month. A custom first EMI date retains its day of month where possible and uses the last day in shorter months. Yearly schedule groups contain up to twelve consecutive installments. One-time and recurring prepayments apply after the month's EMI, are capped at the remaining principal, and shorten the term while preserving the regular EMI. Processing fees are outside the financed principal and EMI; total borrowing cost equals principal plus interest plus the processing fee.

Loan type rate presets are illustrative, editable values, not live lender offers. The lowest cost marker in offer comparison is a mathematical comparison, not a lending recommendation. The model excludes prepayment penalties, other fees, insurance, taxes, changes in interest rates, payment holidays, and lender-specific rounding or disbursement rules. Actual lender terms and dates may differ.

All calculations run locally. Last and saved configurations use `localStorage`. Share URLs contain only calculator parameters, not personal information. The PDF summarizes the base loan configuration; the CSV contains the full schedule.

