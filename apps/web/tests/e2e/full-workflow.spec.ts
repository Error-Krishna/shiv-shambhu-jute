import { expect, test } from '@playwright/test';

const API_BASE = process.env.E2E_API_BASE_URL ?? 'http://localhost:4000/api/v1';
const BOOTSTRAP_TOKEN =
  process.env.OWNER_BOOTSTRAP_TOKEN ?? 'bootstrap-secret-token-minimum-32-characters-long';
const OWNER_EMAIL = 'e2e-owner@jute-factory.example';
const OWNER_PASSWORD = 'JuteE2EOwner#2026Strong!';

test.describe('Full-Stack Browser E2E: Owner Journey Across Phases 1-8', () => {
  test('logs in, configures GST/parties/catalog, posts purchase/sale/PDF, clears cheque, records expense, reconciles bank CSV, and verifies dashboard', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    // Provision initial owner if DB is fresh (ignore 409 if already provisioned)
    const bootstrapRes = await request.post(`${API_BASE}/auth/bootstrap`, {
      headers: { 'x-bootstrap-token': BOOTSTRAP_TOKEN },
      data: {
        email: OWNER_EMAIL,
        fullName: 'E2E Owner',
        password: OWNER_PASSWORD,
      },
    });
    expect([201, 409]).toContain(bootstrapRes.status());

    // 1. Login via real browser UI
    await page.goto('/login');
    await page.getByLabel('Email address').fill(OWNER_EMAIL);
    await page.getByLabel('Password').fill(OWNER_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Owner Financial Dashboard')).toBeVisible();
    await expect(page.getByText(/Net Profit: Unavailable/i)).toBeVisible();

    // 2. Settings & Tax Master
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByLabel('Legal Business Name').fill('Shiv Shambhu Jute Mills');
    await page.getByLabel('Registered State').fill('West Bengal');
    await page.getByLabel('Invoice Prefix').fill('SSJ');
    await page.getByRole('button', { name: 'Save Business Settings' }).click();
    await expect(
      page.getByText(/Business settings and invoice numbering preferences saved/i),
    ).toBeVisible();

    await page.getByPlaceholder('Slab Name (e.g. GST 5%)').fill('GST 5%');
    await page.getByPlaceholder('Rate % (e.g. 5.00)').fill('5.00');
    await page.getByRole('button', { name: 'Add Tax Rate' }).click();
    await expect(page.getByText('GST 5%').first()).toBeVisible();

    // 3. Parties (Supplier & Customer)
    await page.getByRole('link', { name: 'Parties' }).click();
    await expect(page).toHaveURL(/\/parties$/);

    await page.getByLabel('Role', { exact: true }).selectOption('SUPPLIER');
    await page.getByLabel('Party name').fill('Hooghly Raw Jute');
    await page.getByLabel('State').fill('West Bengal');
    await page.getByRole('button', { name: /Create Party/i }).click();
    await expect(page.getByText('Hooghly Raw Jute').first()).toBeVisible();

    await page.getByLabel('Role', { exact: true }).selectOption('CUSTOMER');
    await page.getByLabel('Party name').fill('Burdwan Traders');
    await page.getByLabel('State').fill('West Bengal');
    await page.getByRole('button', { name: /Create Party/i }).click();
    await expect(page.getByText('Burdwan Traders').first()).toBeVisible();

    // 4. Purchases Draft -> Post
    await page.getByRole('link', { name: 'Purchases' }).click();
    await expect(page).toHaveURL(/\/purchases$/);
    const purForm = page.locator('form').first();
    await purForm
      .getByRole('combobox', { name: 'Supplier', exact: true })
      .selectOption({ label: 'Hooghly Raw Jute' });
    await purForm.getByRole('textbox', { name: 'Supplier Invoice No' }).fill('SUP-E2E-1');
    await purForm.getByRole('textbox', { name: 'Description' }).fill('Raw Jute Grade TD4');
    await purForm.getByRole('textbox', { name: 'Qty' }).fill('10');
    await purForm.getByRole('textbox', { name: 'Rate (₹)' }).fill('200.00');
    await purForm.getByRole('button', { name: 'Save Purchase Draft' }).click();
    await expect(page.getByRole('cell', { name: 'SUP-E2E-1' })).toBeVisible();
    await page.getByRole('button', { name: 'Post', exact: true }).first().click();
    await expect(page.getByText('Purchase posted to ledger.')).toBeVisible();

    // 5. Sales Draft -> Post & Download PDF
    await page.getByRole('link', { name: 'Sales' }).click();
    await expect(page).toHaveURL(/\/sales$/);
    const saleForm = page.locator('form').first();
    await saleForm
      .getByRole('combobox', { name: 'Customer', exact: true })
      .selectOption({ label: 'Burdwan Traders' });
    await saleForm.getByRole('combobox', { name: 'GST Treatment' }).selectOption('NO_GST');
    await saleForm.getByRole('textbox', { name: 'Description' }).fill('Finished Jute Twine');
    await saleForm.getByRole('textbox', { name: 'Qty' }).fill('20');
    await saleForm.getByRole('textbox', { name: 'Rate (₹)' }).fill('250.00');
    await saleForm.getByRole('button', { name: 'Save Sales Draft' }).click();
    await page
      .getByRole('button', { name: /Post & Issue #/i })
      .first()
      .click();
    await expect(page.getByText(/SSJ\/\d{4}-\d{2}\/0001/).first()).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).first().click();
    const pdfDownload = await downloadPromise;
    expect(pdfDownload.suggestedFilename()).toContain('.pdf');

    // 6. Payments -> Record Cheque -> Manual Clear
    await page.getByRole('link', { name: 'Payments' }).click();
    await expect(page).toHaveURL(/\/payments$/);
    const payForm = page.locator('form').first();
    await payForm
      .getByRole('combobox', { name: 'Party', exact: true })
      .selectOption({ label: 'Burdwan Traders (CUSTOMER)' });
    await payForm.getByRole('textbox', { name: 'Amount (₹)' }).fill('5000.00');
    await payForm.getByRole('combobox', { name: 'Mode', exact: true }).selectOption('CHEQUE');
    await payForm.getByRole('textbox', { name: 'Reference / Cheque / UTR No' }).fill('CHQ-E2E-77');
    await payForm.getByRole('button', { name: 'Record Payment' }).click();
    await expect(page.getByText('PENDING_CLEARING').first()).toBeVisible();

    await page.getByRole('button', { name: 'Clear Cheque' }).first().click();
    await expect(page.getByText('VERIFIED').first()).toBeVisible();

    // 7. Expenses
    await page.getByRole('link', { name: 'Expenses' }).click();
    await expect(page).toHaveURL(/\/expenses$/);
    await page.getByPlaceholder('e.g. Electricity, Freight').fill('Mill Freight');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Mill Freight').first()).toBeVisible();

    await page.getByRole('textbox', { name: 'Payee Name' }).fill('Kolkata Transport');
    await page.getByRole('textbox', { name: 'Amount (₹)' }).fill('900.00');
    await page.getByRole('textbox', { name: 'Description' }).fill('Inbound bale cartage');
    await page.getByRole('button', { name: 'Save Expense Draft' }).click();
    await page.getByRole('button', { name: 'Post', exact: true }).first().click();
    await expect(page.getByText('Expense posted.')).toBeVisible();

    // 8. Bank Reconciliation CSV Preview & Import
    await page.getByRole('link', { name: 'Bank Recon' }).click();
    await expect(page).toHaveURL(/\/bank-reconciliation$/);
    await page.getByPlaceholder('Account Label (e.g. HDFC Current)').fill('SBI Main');
    await page.getByPlaceholder('Bank Name').fill('State Bank of India');
    await page.getByPlaceholder('Last 4 or Masked Number').fill('XXXXXX4321');
    await page.getByRole('button', { name: 'Add Bank Account' }).click();
    await expect(page.getByText(/Registered masked account XXXXXX4321/)).toBeVisible();

    const csvPayload = [
      'Date,Narration,Reference,Debit,Credit',
      `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())},CHQ CLG BURDWAN,CHQ-E2E-77,,5000.00`,
    ].join('\n');

    await page.locator('input[type="file"]').setInputFiles({
      name: 'e2e-statement.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvPayload, 'utf8'),
    });
    await page.getByRole('button', { name: 'Preview Statement' }).click();
    await expect(page.getByText(/Preview: 1 valid rows/)).toBeVisible();

    await page.getByRole('button', { name: 'Commit Import' }).click();
    await expect(page.getByText(/Statement imported: 1 new rows queued/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm Match' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Match' }).first().click();
    await expect(
      page.getByText('Bank transaction confirmed and linked to ledger entry.'),
    ).toBeVisible();

    // 9. Return to Dashboard & verify reconciled INR totals + CSV Export
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Net Profit: Unavailable/i)).toBeVisible();
    await expect(page.getByText(/5,000\.00/).first()).toBeVisible();
  });
});
