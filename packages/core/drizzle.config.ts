import type { Config } from 'drizzle-kit';

export default {
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.CONTENT_LAB_DB_PATH
      ? `file:${process.env.CONTENT_LAB_DB_PATH.replace(/\\/g, '/')}`
      : 'file:../../data/content-lab.db',
  },
} satisfies Config;
