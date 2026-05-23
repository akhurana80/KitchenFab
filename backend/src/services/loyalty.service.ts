import { query } from "../db";

export async function awardLoyaltyPoints(
  userId: string,
  points: number,
  reason: string,
  referenceId?: string,
  note?: string
): Promise<boolean> {
  try {
    await query(
      `insert into loyalty_points (user_id, points, reason, reference_id, note)
       values ($1, $2, $3, $4, $5)`,
      [userId, points, reason, referenceId ?? null, note ?? null]
    );
    return true;
  } catch (e: any) {
    if (e.code === "23505") return false; // already awarded
    throw e;
  }
}

export async function getLoyaltyPoints(userId: string): Promise<number> {
  const result = await query<{ total: string }>(
    `select coalesce(sum(points), 0) as total from loyalty_points where user_id = $1`,
    [userId]
  );
  return Number(result.rows[0]?.total ?? 0);
}
