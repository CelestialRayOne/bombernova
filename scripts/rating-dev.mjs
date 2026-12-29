// The rating server on this PC, for trying ranked play out between two windows (nothing is kept).
process.env.RATING_DEV = '1';
await import('../server/main.ts');
