import pg from "pg";
import crypto from "node:crypto";
import dotenv from "dotenv";
import path from "node:path";

dotenv.config({
  path: path.resolve(process.cwd(), "backend-v12-test", ".env"),
  quiet: true,
});

let pool;
function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error("Prize database connection is not configured. Check backend-v12-test/.env.");
    }
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : false,
      max: 5,
    });
  }
  return pool;
}

export async function getPrizes() {
  const campaign = process.env.CAMPAIGN_ID || "black-friday-2026";
  const { rows } = await getPool().query(
    `SELECT t.id, t.label, t.percent, t.weight, t.max_wins, t.win_count,
       t.shopify_discount_node_id,
       COUNT(c.code)::int AS total_codes,
       COUNT(c.code) FILTER (WHERE c.assigned_email_hash IS NULL)::int AS available_codes,
       COUNT(c.code) FILTER (WHERE c.assigned_email_hash IS NOT NULL)::int AS assigned_codes
     FROM prize_tiers t
     LEFT JOIN prize_codes c ON c.campaign_id=t.campaign_id AND c.tier_id=t.id
     WHERE t.campaign_id=$1
     GROUP BY t.campaign_id,t.id,t.label,t.percent,t.weight,t.max_wins,t.win_count,t.shopify_discount_node_id
     ORDER BY t.percent`,
    [campaign],
  );
  return rows;
}


export async function createPrizeTier({ label, percent, weight, maxWins }) {
  const campaign = process.env.CAMPAIGN_ID || "black-friday-2026";
  const cleanLabel = String(label || "").trim();

  if (!cleanLabel || cleanLabel.length > 100) {
    throw new Error("Enter a prize name (maximum 100 characters).");
  }
  if (!Number.isSafeInteger(percent) || percent < 1 || percent > 100) {
    throw new Error("Discount percentage must be between 1 and 100.");
  }
  if (!Number.isSafeInteger(weight) || weight < 1 || weight > 1000000) {
    throw new Error("Draw weight must be between 1 and 1,000,000.");
  }
  if (maxWins !== null && (!Number.isSafeInteger(maxWins) || maxWins < 0)) {
    throw new Error("Maximum wins must be zero or greater, or unlimited.");
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [campaign]);

    const id = `tier_${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

    await client.query(
      `INSERT INTO prize_tiers (campaign_id, id, label, percent, weight, max_wins)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [campaign, id, cleanLabel, percent, weight, maxWins]
    );

    await client.query("COMMIT");
    return { success: true, id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function savePrizes(prizes) {
  const campaign = process.env.CAMPAIGN_ID || "black-friday-2026";
  if (!Array.isArray(prizes) || prizes.length === 0 || prizes.length > 50) throw new Error("Invalid prize settings.");
  const ids = new Set();
  for (const p of prizes) {
    if (typeof p.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(p.id) || ids.has(p.id)) throw new Error("Invalid or duplicate prize ID.");
    ids.add(p.id);
    if (typeof p.label !== "string" || !p.label.trim() || p.label.length > 100) throw new Error("Prize names must be between 1 and 100 characters.");
    if (!Number.isSafeInteger(p.percent) || p.percent < 1 || p.percent > 100) throw new Error("Discount percentages must be between 1 and 100.");
    if (!Number.isSafeInteger(p.weight) || p.weight < 1 || p.weight > 1000000) throw new Error("Probability weights must be between 1 and 1,000,000.");
    if (p.max_wins !== null && (!Number.isSafeInteger(p.max_wins) || p.max_wins < 0)) throw new Error("Maximum wins must be zero or greater, or unlimited.");
  }
  const totalWeight = prizes.reduce((sum, p) => sum + p.weight, 0);
  if (!Number.isSafeInteger(totalWeight) || totalWeight <= 0) throw new Error("Invalid total probability weight.");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [campaign]);
    const { rows: existing } = await client.query(
      `SELECT t.id,t.win_count,t.percent,
        (SELECT COUNT(*)::int FROM prize_codes c WHERE c.campaign_id=t.campaign_id AND c.tier_id=t.id) AS total_codes
       FROM prize_tiers t WHERE t.campaign_id=$1 FOR UPDATE`, [campaign]);
    if (existing.length !== prizes.length || existing.some(t => !ids.has(t.id))) {
      throw new Error("Adding or removing prize tiers is not enabled in this version. Existing tier IDs must be preserved.");
    }
    const byId = new Map(existing.map(t => [t.id, t]));
    for (const p of prizes) {
      const current = byId.get(p.id);
      if (p.max_wins !== null && p.max_wins < current.win_count) throw new Error(`${p.label}: maximum wins cannot be below ${current.win_count}.`);
      if (p.percent !== current.percent && Number(current.total_codes) > 0) {
        throw new Error(`${p.label}: percentage cannot change while Shopify codes exist for this tier. Create a new tier/discount set before changing a live offer.`);
      }
      await client.query(
        `UPDATE prize_tiers SET label=$1,percent=$2,weight=$3,max_wins=$4 WHERE campaign_id=$5 AND id=$6`,
        [p.label.trim(), p.percent, p.weight, p.max_wins, campaign, p.id]);
    }
    await client.query("COMMIT");
    return { success: true };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
async function shopifyGraphql(admin, query, variables) {
  const response = await admin.graphql(query, { variables });
  const json = await response.json();
  if (!response.ok || json.errors?.length) throw new Error(`Shopify API error: ${(json.errors || []).map(e => e.message).join("; ") || response.statusText}`);
  return json.data;
}

/**
 * Creates one Shopify percentage-off discount with unique one-use codes,
 * then stores those verified codes in the game database.
 */
export async function provisionPrizeCodes({ admin, tierId, count, startsAt, endsAt }) {
  if (!Number.isInteger(count) || count < 1 || count > 5000) throw new Error("Choose between 1 and 5,000 codes.");
  const startDateTime = /^\d{4}-\d{2}-\d{2}$/.test(startsAt || "") ? `${startsAt}T00:00:00Z` : startsAt;
  const endDateTime = /^\d{4}-\d{2}-\d{2}$/.test(endsAt || "") ? `${endsAt}T23:59:59Z` : endsAt;
  if (!startDateTime || !endDateTime || Number.isNaN(Date.parse(startDateTime)) || Number.isNaN(Date.parse(endDateTime)) || Date.parse(endDateTime) <= Date.parse(startDateTime)) {
    throw new Error("Enter valid campaign start and end dates; the end must be later than the start.");
  }

  const campaign = process.env.CAMPAIGN_ID || "black-friday-2026";
  const db = getPool();
  const client = await db.connect();
  let locked = false;
  try {
    // Use the same campaign lock as draws and settings saves. This prevents
    // simultaneous provisioning, prize edits, and allocations during setup.
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [campaign]);
    locked = true;

    const { rows } = await client.query(
      `SELECT t.id,t.label,t.percent,t.max_wins,t.win_count,t.shopify_discount_node_id,
        (SELECT COUNT(*)::int FROM prize_codes c WHERE c.campaign_id=t.campaign_id AND c.tier_id=t.id) AS total_codes
       FROM prize_tiers t WHERE t.campaign_id=$1 AND t.id=$2`,
      [campaign, tierId]);
    const tier = rows[0];
    if (!tier) throw new Error("Prize tier not found. Save the prize settings and refresh.");
    if (Number(tier.total_codes) > 0) throw new Error("This tier already has codes. Provisioning is blocked to prevent duplicate discounts.");
    if (tier.max_wins !== null && count > Math.max(0, Number(tier.max_wins) - Number(tier.win_count))) {
      throw new Error(`You can provision at most ${Math.max(0, Number(tier.max_wins) - Number(tier.win_count))} codes for this tier because of its remaining win cap.`);
    }

    const prefix = `ONB-${tier.id.toUpperCase()}`;
    const codes = Array.from({ length: count }, () => `${prefix}-${crypto.randomBytes(8).toString("hex").toUpperCase()}`);
    const createMutation = `mutation CreateDiscount($input: DiscountCodeBasicInput!) {
      discountCodeBasicCreate(basicCodeDiscount: $input) {
        codeDiscountNode { id }
        userErrors { field message }
      }
    }`;
    const created = await shopifyGraphql(admin, createMutation, {
      input: {
        title: `Onboard Claw ${tier.label} ${campaign}`,
        code: codes[0],
        startsAt: startDateTime,
        endsAt: endDateTime,
        usageLimit: 1,
        appliesOncePerCustomer: true,
        context: { all: "ALL" },
        customerGets: { value: { percentage: Number(tier.percent) / 100 }, items: { all: true } },
      },
    });
    const createResult = created.discountCodeBasicCreate;
    if (createResult.userErrors?.length) throw new Error(createResult.userErrors.map(e => e.message).join("; "));
    const discountId = createResult.codeDiscountNode?.id;
    if (!discountId) throw new Error("Shopify did not return a discount ID.");

    // Persist the first code and discount ID immediately. If a later bulk job
    // fails, this tier is still safely marked as provisioned and cannot be
    // blindly provisioned a second time.
    await client.query("BEGIN");
    await client.query(
      `UPDATE prize_tiers SET shopify_discount_node_id=$1 WHERE campaign_id=$2 AND id=$3`,
      [discountId, campaign, tierId]);
    await client.query(
      "INSERT INTO prize_codes(code,campaign_id,tier_id) VALUES($1,$2,$3)",
      [codes[0], campaign, tierId]);
    await client.query("COMMIT");

    const bulkMutation = `mutation AddCodes($id: ID!, $codes: [DiscountRedeemCodeInput!]!) {
      discountRedeemCodeBulkAdd(discountId: $id, codes: $codes) {
        bulkCreation { id }
        userErrors { field message }
      }
    }`;
    const jobQuery = `query BulkJob($id: ID!) {
      discountRedeemCodeBulkCreation(id: $id) { done importedCount failedCount codesCount }
    }`;

    let totalInserted = 1;
    for (let i = 1; i < codes.length; i += 250) {
      const batch = codes.slice(i, i + 250);
      const bulkData = await shopifyGraphql(admin, bulkMutation, {
        id: discountId, codes: batch.map(code => ({ code })),
      });
      const bulkResult = bulkData.discountRedeemCodeBulkAdd;
      if (bulkResult.userErrors?.length) throw new Error(bulkResult.userErrors.map(e => e.message).join("; "));
      const jobId = bulkResult.bulkCreation?.id;
      if (!jobId) throw new Error("Shopify did not return a bulk code import job.");
      let complete = false;
      for (let attempt = 0; attempt < 60; attempt++) {
        await sleep(2000);
        const status = (await shopifyGraphql(admin, jobQuery, { id: jobId })).discountRedeemCodeBulkCreation;
        if (status?.done) {
          if (Number(status.failedCount) !== 0 || Number(status.importedCount) !== batch.length) {
            throw new Error(`Shopify imported ${status.importedCount} of ${batch.length} codes. ${totalInserted} verified codes are already saved in the game inventory. Inspect Shopify before any retry.`);
          }
          complete = true;
          break;
        }
      }
      if (!complete) throw new Error(`Timed out waiting for Shopify. ${totalInserted} verified codes are already saved in the game inventory. Inspect Shopify before any retry.`);
      await client.query("BEGIN");
      for (const code of batch) {
        await client.query("INSERT INTO prize_codes(code,campaign_id,tier_id) VALUES($1,$2,$3)", [code, campaign, tierId]);
      }
      await client.query("COMMIT");
      totalInserted += batch.length;
    }
    return { count: totalInserted, tier: tier.label };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    if (locked) await client.query("SELECT pg_advisory_unlock(hashtext($1))", [campaign]).catch(() => {});
    client.release();
  }
}
