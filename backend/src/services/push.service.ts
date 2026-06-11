import { query } from "../db";

export async function saveDeviceToken(userId: string, token: string, platform: string) {
  await query(
    `insert into device_tokens (user_id, token, platform)
     values ($1, $2, $3)
     on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now()`,
    [userId, token, platform]
  );
}

export async function sendPushToUser(userId: string, title: string, body: string, data: Record<string, string> = {}) {
  const tokens = await query<{ token: string }>("select token from device_tokens where user_id = $1", [userId]);
  if (tokens.rows.length === 0) return { sent: 0 };

  const expoTokens = tokens.rows.map(r => r.token).filter(t => t.startsWith("ExponentPushToken["));
  if (expoTokens.length === 0) return { sent: 0 };

  const messages = expoTokens.map(to => ({
    to,
    title,
    body,
    data,
    sound: "default",
    priority: "high",
  }));

  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "Accept-Encoding": "gzip, deflate",
    },
    body: JSON.stringify(messages),
  });

  const result = await res.json() as { data: Array<{ status: string }> };
  const sent = Array.isArray(result.data) ? result.data.filter(r => r.status === "ok").length : 0;
  return { sent, total: expoTokens.length };
}
