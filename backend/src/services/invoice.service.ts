import { query } from "../db";
import { sendEmail } from "./email.service";

const rupees = (paise: number) => `₹${(Number(paise || 0) / 100).toFixed(2)}`;
const esc = (s: string) =>
  String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

type InvoiceData = {
  id: string;
  created_at: string;
  order_type: string;
  status: string;
  subtotal_paise: number;
  tax_paise: number;
  gst_food_paise: number;
  gst_services_paise: number;
  platform_fee_paise: number;
  delivery_fee_paise: number;
  packaging_paise: number;
  tip_paise: number;
  discount_paise: number;
  total_paise: number;
  coupon_code: string | null;
  delivery_address: string | null;
  restaurant_name: string | null;
  restaurant_address: string | null;
  customer_name: string | null;
  customer_email: string | null;
  items: Array<{ name: string; quantity: number; price_paise: number; modifiers: unknown }>;
};

async function loadInvoice(orderId: string): Promise<InvoiceData | null> {
  const o = await query<InvoiceData>(
    `select o.id, o.created_at, o.order_type, o.status,
            o.subtotal_paise, o.tax_paise, o.gst_food_paise, o.gst_services_paise,
            o.platform_fee_paise, o.delivery_fee_paise,
            o.packaging_paise, o.tip_paise,
            o.discount_paise, o.total_paise, o.coupon_code, o.delivery_address,
            r.name as restaurant_name, r.address as restaurant_address,
            coalesce(c.name, nullif(trim(coalesce(c.first_name,'') || ' ' || coalesce(c.last_name,'')), '')) as customer_name,
            c.email as customer_email
       from orders o
       left join restaurants r on r.id = o.restaurant_id
       left join users c on c.id = o.customer_id
      where o.id = $1`,
    [orderId]
  );
  const row = o.rows[0];
  if (!row) return null;
  const items = await query(
    "select name, quantity, price_paise, modifiers from order_items where order_id = $1 order by id",
    [orderId]
  );
  return { ...row, items: items.rows as InvoiceData["items"] };
}

export function buildInvoiceHtml(d: InvoiceData): string {
  const shortId = d.id.slice(-8).toUpperCase();
  const date = new Date(d.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  const rows = d.items.map(it => {
    const mods = Array.isArray(it.modifiers)
      ? (it.modifiers as Array<{ name?: string }>).filter(m => m && m.name).map(m => esc(m.name!)).join(", ")
      : "";
    return `<tr>
      <td style="padding:8px 0;border-bottom:1px solid #eee">${it.quantity}× ${esc(it.name)}${mods ? `<div style="color:#888;font-size:12px">${mods}</div>` : ""}</td>
      <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${rupees(it.price_paise * it.quantity)}</td>
    </tr>`;
  }).join("");

  const line = (label: string, val: number, opts: { neg?: boolean; strong?: boolean } = {}) =>
    val || opts.strong
      ? `<tr>
          <td style="padding:4px 0;${opts.strong ? "font-weight:700;font-size:16px" : "color:#555"}">${esc(label)}</td>
          <td style="padding:4px 0;text-align:right;${opts.strong ? "font-weight:700;font-size:16px" : "color:#555"}">${opts.neg ? "−" : ""}${rupees(val)}</td>
        </tr>`
      : "";

  return `<div style="font-family:system-ui,Arial,sans-serif;max-width:520px;margin:auto;color:#1a1a1a">
    <h2 style="margin:0 0 2px">Tax Invoice</h2>
    <p style="color:#888;margin:0 0 16px">Order #${shortId} · ${esc(date)} · ${esc(d.order_type.replace(/_/g, " "))}</p>
    <div style="background:#f7f5f2;border-radius:12px;padding:14px;margin-bottom:16px">
      <div style="font-weight:700">${esc(d.restaurant_name ?? "Restaurant")}</div>
      ${d.restaurant_address ? `<div style="color:#666;font-size:13px">${esc(d.restaurant_address)}</div>` : ""}
      ${d.customer_name ? `<div style="margin-top:8px;font-size:13px"><b>Billed to:</b> ${esc(d.customer_name)}</div>` : ""}
      ${d.delivery_address ? `<div style="font-size:13px;color:#666">${esc(d.delivery_address)}</div>` : ""}
    </div>
    <table style="width:100%;border-collapse:collapse">${rows}</table>
    <table style="width:100%;border-collapse:collapse;margin-top:12px">
      ${line("Subtotal", d.subtotal_paise)}
      ${(d.gst_food_paise || d.gst_services_paise)
        ? line("GST 5% (food & packaging)", d.gst_food_paise) + line("GST 18% (platform & delivery)", d.gst_services_paise)
        : line("GST (govt. taxes)", d.tax_paise)}
      ${line("Delivery fee", d.delivery_fee_paise)}
      ${line("Packaging charge", d.packaging_paise)}
      ${line("Platform fee", d.platform_fee_paise)}
      ${line("Tip", d.tip_paise)}
      ${d.discount_paise ? line(`Discount${d.coupon_code ? ` (${esc(d.coupon_code)})` : ""}`, d.discount_paise, { neg: true }) : ""}
      <tr><td colspan="2" style="border-top:2px solid #1a1a1a;padding-top:4px"></td></tr>
      ${line("Total", d.total_paise, { strong: true })}
    </table>
    <p style="color:#aaa;font-size:12px;margin-top:20px">Thank you for ordering with KitchenFab. This is a system-generated invoice.</p>
  </div>`;
}

/** Send the invoice email for an order. Returns why it was/wasn't sent. */
export async function sendInvoiceEmail(orderId: string): Promise<{ sent: boolean; reason?: string }> {
  const d = await loadInvoice(orderId);
  if (!d) return { sent: false, reason: "order_not_found" };
  if (!d.customer_email) return { sent: false, reason: "no_customer_email" };
  const res = await sendEmail({
    to: d.customer_email,
    subject: `Your KitchenFab invoice — Order #${d.id.slice(-8).toUpperCase()}`,
    html: buildInvoiceHtml(d),
  });
  return { sent: res.sent, reason: res.dev ? "dev_no_provider" : res.sent ? undefined : "send_failed" };
}
