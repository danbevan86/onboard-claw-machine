import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { getPrizes, savePrizes, provisionPrizeCodes, createPrizeTier } from "../db/prizes.server";

export const loader = async ({ request }) => {
  await authenticate.admin(request);
  return { prizes: await getPrizes(), campaign: process.env.CAMPAIGN_ID || "black-friday-2026" };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  try {
    const form = await request.formData();
    const intent = form.get("intent");
    if (intent === "add") {
      await createPrizeTier({
        label: String(form.get("label") || ""),
        percent: Number(form.get("percent")),
        weight: Number(form.get("weight")),
        maxWins: form.get("maxWins") === "" ? null : Number(form.get("maxWins")),
      });
      return { intent, success: true };
    }
    if (intent === "save") {
      const raw = form.get("prizes");
      if (typeof raw !== "string" || raw.length > 50000) throw new Error("Invalid prize data.");
      await savePrizes(JSON.parse(raw));
      return { intent, success: true };
    }
    if (intent === "provision") {
      const count = Number(form.get("count"));
      const result = await provisionPrizeCodes({
        admin,
        tierId: String(form.get("tierId") || ""),
        count,
        startsAt: String(form.get("startsAt") || ""),
        endsAt: String(form.get("endsAt") || ""),
      });
      return { intent, success: true, ...result };
    }
    throw new Error("Unknown action.");
  } catch (error) {
    console.error("[Prize Manager]", error);
    return { success: false, error: error instanceof SyntaxError ? "Invalid prize data." : error.message };
  }
};

export default function PrizeManager() {
  const { prizes: loadedPrizes, campaign } = useLoaderData();
  const [newTier, setNewTier] = useState({
    label: "", percent: "10", weight: "10", maxWins: ""
  });
  const fetcher = useFetcher();
  const [prizes, setPrizes] = useState(loadedPrizes);
  const [provision, setProvision] = useState({});
  const busy = fetcher.state !== "idle";
  const update = (id, field, value) => setPrizes(current => current.map(p => p.id === id ? { ...p, [field]: value } : p));
  const totalWeight = prizes.reduce((sum, p) => sum + Number(p.weight || 0), 0);
  const save = () => fetcher.submit({ intent: "save", prizes: JSON.stringify(prizes) }, { method: "post" });
  const runProvision = (p) => {
    const v = provision[p.id] || {};
    fetcher.submit({
      intent: "provision", tierId: p.id, count: String(v.count || ""),
      startsAt: v.startsAt || "", endsAt: v.endsAt || "",
    }, { method: "post" });
  };

  useEffect(() => {
    if (
      ["add", "save", "provision"].includes(fetcher.data?.intent) &&
      fetcher.data.success
    ) {
      window.location.reload();
    }
  }, [fetcher.data]);

  return (
    <s-page heading="Prize Management">
      <s-section heading="Campaign">
        <s-paragraph>Campaign: {campaign}</s-paragraph>
        <s-paragraph>Manage prize discounts, draw probabilities, win caps and Shopify code inventory.</s-paragraph>
        <s-stack direction="inline" gap="base">
          <s-badge tone="info">{prizes.length} prize tiers</s-badge>
          <s-badge>Total draw weight: {totalWeight}</s-badge>
          <s-badge tone={prizes.every(p => Number(p.available_codes) > 0) ? "success" : "warning"}>
            {prizes.reduce((n,p) => n + Number(p.available_codes || 0), 0)} available codes
          </s-badge>
        </s-stack>
      </s-section>

      {fetcher.data?.success === false && (
        <s-section>
          <s-banner tone="critical">{fetcher.data.error}</s-banner>
        </s-section>
      )}
      {fetcher.data?.success === true && (
        <s-section>
          <s-banner tone="success">
            {fetcher.data.intent === "provision"
              ? `Created ${fetcher.data.count} Shopify codes for ${fetcher.data.tier}.`
              : "Prize settings saved."}
          </s-banner>
        </s-section>
      )}

      <s-section heading="Prize tiers">
        <s-section heading="Add prize tier">
          <s-stack direction="block" gap="base">
            <s-text-field
              label="Prize name"
              value={newTier.label}
              onChange={e => setNewTier(v => ({ ...v, label: e.target.value }))}
            />
            <s-number-field
              label="Discount percentage"
              min="1"
              max="100"
              value={newTier.percent}
              onChange={e => setNewTier(v => ({ ...v, percent: e.target.value }))}
            />
            <s-number-field
              label="Draw weight"
              min="1"
              max="1000000"
              value={newTier.weight}
              onChange={e => setNewTier(v => ({ ...v, weight: e.target.value }))}
            />
            <s-number-field
              label="Maximum wins (blank = unlimited)"
              min="0"
              value={newTier.maxWins}
              onChange={e => setNewTier(v => ({ ...v, maxWins: e.target.value }))}
            />
            <s-button
              variant="primary"
              disabled={busy || !newTier.label.trim()}
              loading={busy}
              onClick={() => fetcher.submit(
                { intent: "add", ...newTier },
                { method: "post" }
              )}
            >
              Add prize tier
            </s-button>
          </s-stack>
        </s-section>
        <s-paragraph>Weights determine relative draw probability. Maximum wins is a hard cap; leave blank for unlimited.</s-paragraph>
        <s-stack direction="block" gap="base">
          {prizes.map(p => {
            const chance = totalWeight > 0 ? (Number(p.weight) / totalWeight * 100).toFixed(2) : "0.00";
            const hasCodes = Number(p.total_codes) > 0;
            return (
              <s-box key={p.id} padding="base" border="base" borderRadius="base">
                <s-stack direction="block" gap="base">
                  <s-heading>{p.label} · {p.percent}% OFF</s-heading>
                  <s-stack direction="inline" gap="base">
                    <s-badge>{p.id}</s-badge>
                    <s-badge tone={Number(p.available_codes) > 0 ? "success" : "warning"}>
                      {p.available_codes} available
                    </s-badge>
                    <s-badge>{p.assigned_codes} assigned</s-badge>
                  </s-stack>
                  <s-text-field label="Prize label" value={p.label} onChange={e => update(p.id, "label", e.target.value)} />
                  <s-number-field label="Discount percentage" value={String(p.percent)} min="1" max="100"
                    disabled={hasCodes} onChange={e => update(p.id, "percent", Number(e.target.value))} />
                  {hasCodes && <s-paragraph>Percentage is locked because this tier already has Shopify codes. Create a new tier for a different discount.</s-paragraph>}
                  <s-number-field label="Draw weight" value={String(p.weight)} min="1" max="1000000"
                    onChange={e => update(p.id, "weight", Number(e.target.value))} />
                  <s-paragraph>Estimated chance: {chance}%</s-paragraph>
                  <s-number-field label="Maximum wins (blank = unlimited)"
                    value={p.max_wins === null ? "" : String(p.max_wins)} min="0"
                    onChange={e => update(p.id, "max_wins", e.target.value === "" ? null : Number(e.target.value))} />
                  <s-paragraph>Wins awarded: {p.win_count} · Total codes: {p.total_codes}</s-paragraph>
                  <s-button variant="primary" disabled={busy || totalWeight <= 0} onClick={save}>Save prize settings</s-button>
                  <s-divider />
                  <s-heading>Generate Shopify discount codes</s-heading>
                  {hasCodes ? (
                    <s-banner tone="info">This tier already has a Shopify discount code pool. Duplicate provisioning is disabled.</s-banner>
                  ) : (
                    <>
                      <s-number-field label="Number of one-use codes to create" min="1" max="5000"
                        value={String(provision[p.id]?.count ?? "")}
                        onChange={e => setProvision(cur => ({...cur, [p.id]: {...cur[p.id], count: e.target.value}}))} />
                      <s-date-field label="Discount starts" value={provision[p.id]?.startsAt || ""}
                        onChange={e => setProvision(cur => ({...cur, [p.id]: {...cur[p.id], startsAt: e.target.value}}))} />
                      <s-date-field label="Discount ends" value={provision[p.id]?.endsAt || ""}
                        onChange={e => setProvision(cur => ({...cur, [p.id]: {...cur[p.id], endsAt: e.target.value}}))} />
                      <s-button disabled={busy || !provision[p.id]?.count || !provision[p.id]?.startsAt || !provision[p.id]?.endsAt}
                        loading={busy} onClick={() => runProvision(p)}>Create Shopify codes</s-button>
                    </>
                  )}
                </s-stack>
              </s-box>
            );
          })}
        </s-stack>
      </s-section>
      <s-section heading="Important">
        <s-banner tone="warning">
          Creating codes creates real discounts in Shopify. Confirm the percentage, dates and code quantity before provisioning. Existing assigned codes and play records are not deleted by saving prize settings.
        </s-banner>
      </s-section>
    </s-page>
  );
}
