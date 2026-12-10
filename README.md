# Mortgage Lab

Mortgage Lab is a browser-based simulator for comparing Indonesian mortgage offers in rupiah. It starts with three editable examples covering a 1-year fixed rate, a 3-year fixed rate, and a Fixed Berjenjang offer.

## Run locally

From the repository root, serve the files with any static HTTP server. For example, run `python3 -m http.server 3000` and open [localhost:3000](http://localhost:3000/).

## Publish on GitHub Pages

1. Create a GitHub repository and push these files to its `main` branch. Keep `index.html` and `.nojekyll` at the repository root.
2. In the repository’s **Settings → Pages**, select **Deploy from a branch**.
3. Choose **main** and **/ (root)**, then save. GitHub displays the public URL on that page once deployment finishes.

The site uses static HTML, CSS, and JavaScript. It needs no build step, backend, account, API key, or ChatGPT subscription. All calculations run in the browser, and valid edits are saved in that browser’s local storage.

## Compare offers

- Enter a loan amount and term, then add an offer for each quote. Name the offers and enter any fixed periods in chronological order. Remove all fixed periods to model a loan that floats from month one.
- Enter a common base floating rate and a variance in percentage points. For example, 11% ± 2 percentage points gives 9%, 11%, and 13%. The lower scenario has a floor of 0%.
- Use **Overview** to compare total interest and see when installments rise. The recommendation is the lowest total interest in the selected scenario. The table shows total interest and principal paid for all three scenarios at once.
- Use **Yearly income** to see the estimated monthly income needed in each loan year. By default, the mortgage uses at most one-third of income, so a Rp 10,000,000 installment calls for Rp 30,000,000 in monthly income. Set a custom share to reflect your budget.
- Use **Monthly schedule** to view the annual rate, installment, interest, principal, and remaining balance for each month of a selected loan year. **Export CSV** downloads every month for every offer under the selected scenario, along with the income target.

## Bank offers

Use **Browse bank offers** in the Rate offers panel to select a bank, review the rate schedule and source, and add a scheme to the comparison. **Edit as custom** converts a preset to editable terms. Choose **Enter bank quote** to enter your own schedule for the selected bank.

The initial catalog was checked on 10 December 2026. It includes selected published schedules for BCA, Mandiri, BTN and CIMB Niaga, plus reference rates from OCBC’s June 2026 product disclosure. BNI and BRI have source links and manual quote entry. Named presets use the shared floating scenarios. Check the official offer for eligibility, property and loan limits, fees, and your actual floating rate. Offers outside their published tenor or end date remain visible as simulations and are excluded from the lowest-cost recommendation.

## Calculation assumptions

The simulator uses a reducing balance and equal monthly installments within each rate period. Monthly interest equals the opening balance times the annual rate divided by 12, with the percentage converted to a decimal. Principal is the installment minus interest, and the final installment clears the remaining balance.

When a fixed period ends, the simulator recalculates the installment using the remaining principal, the new annual rate, and the remaining months. The selected floating rate stays constant from the end of the last fixed period through payoff. Portions of fixed periods beyond the loan term have no effect.

The income target uses the highest installment in each loan year divided by the chosen income share. For example, with a 25% share, a Rp 10,000,000 peak payment requires Rp 40,000,000 per month. Estimates exclude fees, taxes, insurance, prepayments, and other debts. Screen values are displayed in whole rupiah or abbreviated in English (M for million, B for billion). CSV payment amounts are shown to two decimals.
