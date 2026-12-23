import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'npx tsx prisma/seed.ts',
  },
  datasource: {
    // Direct (unpooled) Neon connection for migrations.
    // Application runtime continues to use DATABASE_URL via @prisma/adapter-pg.
    url: env('DIRECT_URL'),
  },
})
