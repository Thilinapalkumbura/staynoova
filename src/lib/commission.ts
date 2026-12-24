/** Staynoova's commission on completed hotel stays, in percent (COMMISSION_PERCENT, default 15). */
export const COMMISSION_PERCENT = Math.min(100, Math.max(0, Number(process.env.COMMISSION_PERCENT ?? 15)));

export const commissionOf = (gross: number) => Math.round((gross * COMMISSION_PERCENT) / 100);
export const netOf = (gross: number) => gross - commissionOf(gross);
