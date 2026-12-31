export const DAY = 86_400_000;

export const dayTime = (utcDay: string): number => Date.parse(`${utcDay}T00:00:00Z`);
export const isoDay = (time: number): string => new Date(time).toISOString().slice(0, 10);
